// The war's 1-second visuals and the LIVING WORLD (solo MVP PR 4, owner r0ze 2026-12-12 18:03 JST, wylls-solo-mvp-handoff.md
// §0-1 / §0-3 / §3 "PR 4"): what the map, the strip and the banners show of the pacts and of each nation's road to a win.
// PURE: no world, no clock, no DOM, no canvas. Everything here is read from the goal record the page already polls
// (`__wyllsDemo.world().goal()`: castles, progress, science, economy, exploration, diplomacy, war, pact, result) — VISUAL
// ONLY (diplomacyfx.mjs's principle): the page draws what these functions return and never writes a record, a store or a
// request. Turning every effect off (?pathtiles=off, Effects: off) leaves the match, the save and its replay as they were.
//
//   livingStages(g, prev)     each nation × win path: 'early' | 'mid' | 'near' | 'check' | 'victory' (the handoff's four
//                             stages, near split into near / check as the threat levels are). The threat levels are
//                             demopersona.mjs pathThreat / threatsOf — the AIs' own, not defined again here (r0ze Q-SW3-4
//                             (a)); `mid` is each path's first visible step (below). A stage once reached stays unless the
//                             rules take it back (a castle or the marker lost, a council streak broken): `prev` carries it.
//   livingChanges(a, b)       the stage moments between two answers, as pathTileChanges tells tile moments.
//   livingTiles(g, st, …)     the existing path art (PATH_ART: v_* variations) a stage still lacks round its anchor — only
//                             what the 'goal' / 'variety' layers do not already show there (no art is drawn twice).
//   threatRows(g)             the strip's level per path: who is rising / near / in check, with the turns left when the
//                             record tells them.
//   pactLinks(g)              the pact map marks: alliance links (thick, two colours, a handshake), truces (olive dashed),
//                             offers (dotted, "?"), the broken links of a betrayal (3 turns), the joint attacks' pins.
//   statusMarks(g)            the traitor's dagger and the exile's chain, with their turns left (map/relation.mjs draws them).
//   allyNations(g)            the player's allies (shared vision, r0ze Q-SW2-8 (a): an alliance, never a truce).
//   warEvents(prev, g)        the moments to tell: betrayal, pact, exile, the last bell, a joint attack judged, a nation
//                             near / in check — each keyed, so a record seen twice tells nothing twice.
//   pickBanner(events)        the one banner of a look: check > betrayal > exile > last bell > other (handoff PR 4).
//
// Prior art looked at (the 09:45 rule): Civilization VI's "victory progress" screen and its "Player X is close to a
// Science Victory" notifications (a per-path threshold, told once, then a stronger warning near the end); Old World's
// on-map event toasts; Unciv's VictoryScreen (github.com/yairm210/Unciv core/.../victoryscreen: per-civ progress per
// victory type); freeciv's "spaceship launched" global message (one broadcast with a turn count). Taken: one level per
// nation × path from shared thresholds, told once as it is crossed, and a countdown only where the rules give one.
import { threatsOf, LEVELS } from '../../screens/demopersona.mjs';
import { pathFracs, worldLeft, outOfReach } from '../../screens/demowar.mjs';
import { countStart } from '../../screens/demoexplore.mjs';
import { DIRECTIONS, locate, tileHex } from '../../../permutation-server/web/frontier/fgeo.mjs';
import { project } from '../../../permutation-server/web/map.mjs';
import { pastWarTurns } from '../../../permutation-server/web/frontier/clock.mjs';

const NATIONS = 6;
const isNation = n => Number.isInteger(n) && n >= 0 && n < NATIONS;
const int = Number.isInteger;

/** The five axes (the win paths, PATH_KEYS order) and the stages, in order. */
export const AXES = Object.freeze(['territory', 'science', 'economy', 'exploration', 'diplomacy']);
export const STAGES = Object.freeze(['early', 'mid', 'near', 'check', 'victory']);
export const stageRank = s => STAGES.indexOf(s ?? 'early');
const rankOf = l => LEVELS.indexOf(l ?? null);

/** The share of a great work from which it stands in scaffolding (economyfx.mjs STAGE_AT.scaffold): the economy's 'mid'. */
export const ECONOMY_MID = 0.25;
/**
 * (Pot PR 4, spec ch.6 「取り分の線」) An alliance line's weight by its share: 20 % (cheap) thin, 35 % (standard) as the
 * line always was, 50 % (real split) thick — the share told by the line itself as well as by its small "35%" tag.
 */
export const SHARE_WEIGHT = Object.freeze({ 20: 0.55, 35: 1, 50: 1.6 });
/** The weight factor of share `s` (1 for none or another number: a truce, an old record). */
export const shareWeight = s => SHARE_WEIGHT[s] ?? 1;
/** How many turns a broken link stays on the map after a betrayal. */
export const BROKEN_TURNS = 3;
/** An alliance or truce blinks in its last turns (handoff: 3). */
export const BLINK_LEFT = 3;

// ------------------------------------------------------------------ the science part (the 'check' input)
/** (r0ze 2026-12-29) The turns a nation that has announced its science must hold its own flag castle (the War); 0 where the last tech wins by itself. */
const sciHold = g => Number(g?.science?.rules?.holdBells) || 0;
/** The war's last turn (Infinity where a match has no length). */
const lastTurn = g => (int(g?.posted) && int(g.war?.rules?.matchBells) ? g.posted + g.war.rules.matchBells : Infinity);
/**
 * The turns from now to turn `end`, on which a hold would be complete. One that would end after the war's last turn wins nothing: on the two turns on which the
 * war is over and its result not there yet it stays late, and never "awaiting the result".
 */
const turnsTo = (g, end) => Math.max(end > lastTurn(g) ? 1 : 0, end - g.turn);
/** Nation n's announcement as the world counts it (demoscience.mjs announcedOf: `{nation, at, from, held, hold, winAt}`), or null. */
const announcedBy = (g, n) => (g?.science?.announced ?? []).find(a => a.nation === n) ?? null;
/**
 * (Q-SW4-1 ★) The research share of each nation's next tech, the `sciPart` demopersona.mjs pathThreat asks for 'check'
 * (one tech short and its research over half): the player's own from its pledges (the record's `techs[].pledged / cost`,
 * exact); a rival's pledges are fogged (demoscience recordOf), so its share is its public pace — the turns since its last
 * tech over its mean turns a tech (`science.at`, the bells each nation learned each tech). null: nothing to read.
 */
export function sciParts(g) {
  const s = g?.science, out = Array(NATIONS).fill(null);
  if (!s || !Array.isArray(s.known) || sciHold(g)) return out;   // (in the War the last tech only announces the win: half of it is no win about to come)
  const need = s.rules?.need ?? 3;
  for (let n = 0; n < NATIONS; n++) {
    const k = Number(s.known[n]) || 0;
    if (k <= 0 || k >= need) continue;
    if (n === g.player && Array.isArray(s.techs)) {
      let best = 0;
      for (const t of s.techs) if (!t.known && t.cost > 0) best = Math.max(best, (Number(t.pledged) || 0) / t.cost);
      out[n] = Math.min(1, best);
      continue;
    }
    const at = (s.at?.[n] ?? []).filter(int);
    if (!at.length || !int(s.start) || !int(g.turn)) continue;
    const last = Math.max(...at), each = (last - s.start) / at.length;
    if (each > 0) out[n] = Math.max(0, Math.min(1, (g.turn - last) / each));
  }
  return out;
}

// ------------------------------------------------------------------ threats (the strip, the banners, the map pulses)
/**
 * demopersona.mjs threatsOf over record `g` at its own turn, with the page's science parts. → `[{nation, level, path, frac, paths}]`.
 * (r0ze 2026-12-29) A nation that has announced its science while another holds its castle is near a win, not about to win: no count runs.
 */
export const threatsNow = g => threatsOf(g, g?.turn ?? null, { sciPart: sciParts(g) }).map(t => {
  if (announcedBy(g, t.nation)?.from !== null) return t;
  const paths = t.paths.map(x => (x.path === 'science' && x.level === 'check' ? { ...x, level: 'near' } : x)), top = [...paths].sort((x, y) => rankOf(y.level) - rankOf(x.level) || y.frac - x.frac)[0];
  return { ...t, paths, level: top.level, path: top.path, frac: top.frac };
});

/**
 * The turns left before nation `n` wins by `path`, when the record tells it: the castles' hold (progress reachAt), the
 * marker's hold (its end, from the turn it counts from: demoexplore.mjs countStart), the next council (nextSession − turn),
 * an announced science's hold of the own castle (winAt). null otherwise (science before that, the great work).
 */
export function turnsToWin(g, n, path) {
  if (!g || !int(g.turn)) return null;
  if (path === 'territory') {
    const x = (g.progress ?? []).find(y => y.nation === n);
    return x && int(x.reachAt) ? turnsTo(g, x.reachAt) : null;
  }
  if (path === 'exploration') {
    const x = g.exploration;
    return x && x.holder === n && x.rules?.holdBells ? (int(x.since) ? turnsTo(g, countStart(x, x.since) + x.rules.holdBells) : Math.max(0, x.rules.holdBells - (x.held ?? 0))) : null;
  }
  if (path === 'diplomacy') {
    const d = g.diplomacy;
    return d?.streak?.nation === n && int(d.nextSession) ? Math.max(0, d.nextSession - g.turn) : null;
  }
  if (path === 'science') {
    const a = announcedBy(g, n);
    return a && int(a.winAt) ? turnsTo(g, a.winAt) : null;
  }
  return null;
}

/**
 * (leader-countdown-words, owner r0ze 2026-12-16 18:31 Q-V775-1 (a)) Whether `left` turns to a win (turnsToWin) is longer
 * than the war has left: the leader cannot complete this way any more. (r0ze 2026-12-27: the words are "cannot win this way",
 * and only when it cannot be first by it in the ranking at the war's end either — `out`, demowar.mjs outOfReach; else "may
 * win in the final ranking". Of 36 matches the page had said "cannot win" in, two were won by that very way.) The rule is #773's (clock.mjs pastWarTurns: = turns
 * left → false, +1 → true; false outside the War), compared with the war's left of the SAME goal record (#775's source,
 * goalhud.mjs warLeftOf: the page's own clock runs behind the record while turns pass fast). The strip's badge, the top
 * banner, the map's turns-left disc and the next-step button all read it, so they never disagree with the goal card.
 */
export const lateToWin = (g, left) => pastWarTurns(left, worldLeft(g));   // (verify-pr796: the world's turn, demowar.mjs worldLeft)
/** (lane6) The same for a level: one castle short of the need — or near a win by science in the War —, the count to a win has not begun: a whole hold is still to come. */
const lateAt = (g, path, level, left) => lateToWin(g, level === 'near' && path === 'territory' ? g?.rules?.holdBells ?? null : level === 'near' && path === 'science' ? sciHold(g) || null : left);

/**
 * (ai-stamp-words, owner r0ze 2026-12-16 22:00 Q-LCW-2 (a)) Whether an AI's "Stop the leader" stamp, said by nation
 * `speaker`, has no leader left that can win this war — DISPLAY ONLY, the AI said it as before. The stamp names no nation;
 * "the leader" is the top of the threat levels (screens/demopersona.mjs leaderOf: 'check' above 'near'), so the stamp is
 * late when at least one other nation is in 'check' on a path the war plays and EVERY such check cannot win this way
 * (lateToWin and outOfReach, the strip's own "‼ … · cannot win this way"). One check that fits, one that the final ranking may
 * still make the winner, or a check with no count (the great work: never late), keeps "Stop the leader". 'near' rows have no count and never decide it. false
 * while nobody is in check (as it was) and outside the War. Pure.
 */
export function stopLate(g, speaker, threats = null) {
  if (!g?.war || !Number.isInteger(g.war.left)) return false;
  const keys = (Array.isArray(g.paths) && g.paths.length ? g.paths : ['territory']).filter(p => AXES.includes(p));
  let late = false;
  for (const t of threats ?? threatsNow(g)) {
    if (t.nation === speaker) continue;
    for (const x of t.paths ?? []) {
      if (!keys.includes(x.path) || x.level !== 'check') continue;
      if (!lateToWin(g, turnsToWin(g, t.nation, x.path)) || !outOfReach(g, t.nation, x.path)) return false;
      late = true;
    }
  }
  return late;
}

/**
 * The war strip's level of each path (pure): the nation highest on it — the higher level, then the larger frac, then the
 * lower nation — with its level, its progress words' numbers and the turns left. → `[{path, nation, level, frac, left,
 * late, out, you}]` (nation null while nobody is rising; `late`: in check, but its turns left are longer than the war's — lateToWin —,
 * or near a win by castles, or by science, when no hold can end before the war does; `out`: late, and not first on time by it either — outOfReach).
 */
export function threatRows(g, threats = threatsNow(g)) {
  if (!g?.war) return [];
  const keys = (Array.isArray(g.paths) && g.paths.length ? g.paths : ['territory']).filter(p => AXES.includes(p));
  return keys.map(path => {
    let top = null;
    for (const t of threats) {
      const x = t.paths.find(p => p.path === path);
      if (!x || rankOf(x.level) < 1) continue;
      if (!top || rankOf(x.level) > rankOf(top.level) || (rankOf(x.level) === rankOf(top.level) && x.frac > top.frac)) top = { nation: t.nation, level: x.level, frac: x.frac };
    }
    if (!top) return { path, nation: null, level: null, frac: 0, left: null, late: false, out: false, you: false };
    const left = top.level === 'check' ? turnsToWin(g, top.nation, path) : null, late = lateAt(g, path, top.level, left);
    return { ...top, path, left, late, out: late && outOfReach(g, top.nation, path), you: top.nation === g.player, prog: progressOf(g, top.nation, path) };
  });
}

/** A nation's progress on a path, as numbers for words: `{k, need}` | `{pct}` | `{held, hold}`. */
export function progressOf(g, n, path) {
  const x = pathFracs(g, n).find(p => p.path === path);
  if (!x) return null;
  if (path === 'economy') return { pct: Math.floor((x.frac ?? 0) * 100) };
  if (path === 'exploration') return { held: Math.max(0, Math.min(x.held ?? 0, x.hold ?? 0, int(g.exploration?.since) ? lastTurn(g) - countStart(g.exploration, g.exploration.since) : Infinity)), hold: x.hold ?? 0 };
  if (path === 'science' && x.hold > 0) { const a = announcedBy(g, n); return { held: Math.max(0, Math.min(x.held ?? 0, x.hold, int(a?.from) ? lastTurn(g) - a.from : x.hold)), hold: x.hold }; }   // (announced: the turns its castle is held)
  return { k: Math.min(x.k ?? 0, x.need ?? 0), need: x.need ?? 0 };
}

// ------------------------------------------------------------------ the living world: the stages
/** Whether nation n has taken the first visible step of `axis` in record `g` (the 'mid' stage's line). */
export function midOf(g, n, axis) {
  switch (axis) {
    case 'territory': return ((g.progress ?? []).find(y => y.nation === n)?.captured ?? 0) > 0;
    case 'science': return (Number(g.science?.known?.[n]) || 0) > 0;
    case 'economy': return (Number((g.economy?.sites ?? []).find(s => s.nation === n)?.share) || 0) >= ECONOMY_MID || int((g.economy?.sites ?? []).find(s => s.nation === n)?.done);
    case 'exploration': { const x = g.exploration; return !!x && (x.holder === n || (x.inbound ?? []).some(i => i.nation === n)); }
    case 'diplomacy': {
      const d = g.diplomacy, p = g.pact;
      if ((d?.aidGiven?.[n] ?? 0) > 0 || (d?.earned?.[n] ?? 0) > 0) return true;
      if ((d?.sessions ?? []).some(s => Object.values(s.votes ?? {}).includes(n) || s.chosen === n)) return true;
      if ((d?.truces ?? []).some(t => t.a === n || t.b === n)) return true;
      return (p?.pacts ?? []).some(x => x.a === n || x.b === n);
    }
    default: return false;
  }
}
/** Axes whose stage the rules can take back (a castle lost, the marker lost, a council streak broken); in the War science too: an announced nation loses its castle. */
const CAN_FALL = new Set(['territory', 'exploration', 'diplomacy']);

/**
 * The living world's stages of record `g` (pure): `{turn, axes, stage: {axis: [6]}, level: {axis: [6]}, left: {axis: [6]},
 * late: {axis: [6]}}` (`late`: lateToWin of `left`)
 * — every nation × axis the match plays. `prev` (the last answer, or null — a page's first look, a reload): a stage once
 * reached stays reached; near / check fall back only on the axes the rules can take back (CAN_FALL), never below 'mid'
 * once it was reached. null before the match began (no war, nothing posted).
 */
export function livingStages(g, prev = null, threats = null) {
  if (!g?.war || g.posted === null || g.posted === undefined) return null;
  const axes = AXES.filter(a => (Array.isArray(g.paths) && g.paths.length ? g.paths : ['territory']).includes(a));
  const th = threats ?? threatsNow(g);
  const won = g.result && !g.result.timeout ? g.result.paths ?? [] : [];
  const same = prev && prev.posted === g.posted && prev.player === g.player;
  const out = { v: 1, turn: g.turn, posted: g.posted, player: g.player, axes, stage: {}, level: {}, left: {}, late: {} };
  for (const axis of axes) {
    out.stage[axis] = []; out.level[axis] = []; out.left[axis] = []; out.late[axis] = [];
    for (let n = 0; n < NATIONS; n++) {
      const lv = th[n]?.paths?.find(p => p.path === axis)?.level ?? null;
      let s = won.some(w => w.path === axis && (w.nations ?? []).includes(n)) ? 'victory'
        : lv === 'check' ? 'check' : lv === 'near' ? 'near' : (lv === 'rising' || midOf(g, n, axis)) ? 'mid' : 'early';
      const was = same ? prev.stage?.[axis]?.[n] ?? 'early' : 'early';
      if (stageRank(was) > stageRank(s)) s = CAN_FALL.has(axis) || (axis === 'science' && sciHold(g) > 0) ? (stageRank(was) >= 1 && stageRank(s) < 1 ? 'mid' : s) : was;
      out.stage[axis].push(s);
      out.level[axis].push(lv);
      const left = s === 'check' ? turnsToWin(g, n, axis) : null;
      out.left[axis].push(left);
      out.late[axis].push(lateAt(g, axis, lv, left));
    }
  }
  return out;
}

/** The stage moments between two answers of livingStages: `[{nation, axis, from, to}]` (a fall too). Pure. */
export function livingChanges(a, b) {
  const out = [];
  if (!b) return out;
  for (const axis of b.axes) for (let n = 0; n < NATIONS; n++) {
    const from = a?.stage?.[axis]?.[n] ?? null, to = b.stage[axis][n];
    if (from !== to && !(from === null && to === 'early')) out.push({ nation: n, axis, from, to });
  }
  return out;
}

// ------------------------------------------------------------------ the living world: the tile art a stage still lacks
/**
 * The variation art (map/pathtiles.mjs PATH_ART v_*, existing renders only — no new art, handoff PR 4) each stage wants
 * round its anchor, cumulative: a stage wants its own and every earlier stage's. Territory's anchors are the castles the
 * nation holds of others (its own castle at 'victory' too); science and diplomacy stand round the nation's own castle;
 * the economy round its great-work site; exploration round the unexplored marker (its holder's).
 */
export const LIVING_ART = Object.freeze({
  territory: Object.freeze({ mid: ['v_war_siege'], near: ['v_war_banners'], check: ['v_war_fort'], victory: ['v_war_victory'] }),
  science: Object.freeze({ mid: ['v_sci_observatory'], near: ['v_sci_telescope', 'v_sci_orrery'], check: ['v_sci_crystal'], victory: ['v_sci_academy'] }),
  economy: Object.freeze({ mid: ['v_eco_market'], near: ['v_eco_caravanserai', 'v_eco_bank'], check: ['v_eco_guild'], victory: [] }),
  exploration: Object.freeze({ mid: ['v_exp_outpost', 'v_exp_camp'], near: ['v_exp_lighthouse'], check: ['v_exp_beacon'], victory: ['v_exp_landmark'] }),
  diplomacy: Object.freeze({ mid: ['v_dip_embassy'], near: ['v_dip_council'], check: ['v_dip_festival'], victory: ['v_dip_monument'] }),
});
/** The ids a stage wants (cumulative). */
export function wantsOf(axis, stage) {
  const t = LIVING_ART[axis], r = stageRank(stage), out = [];
  if (!t) return out;
  for (const s of ['mid', 'near', 'check', 'victory']) if (stageRank(s) <= r) out.push(...t[s]);
  return out;
}

const keyOf = (p, q, tile) => `${p},${q},${tile}`;
const tileOf = x => (x && int(x.p) && int(x.q) && int(x.tile) ? { p: x.p, q: x.q, tile: x.tile } : null);
const hexTile = h => { const l = locate(h.q, h.r); return { p: l.p, q: l.q, tile: l.idx, hq: h.q, hr: h.r }; };
/** tile-art's shared per-tile hash (the contract — map/pathtiles-variety.mjs tileHash; this file's salt 340). */
function tileHash(q, r, salt) {
  let h = Math.imul(q | 0, 0x9E3779B1) ^ Math.imul(r | 0, 0x85EBCA77) ^ Math.imul(salt | 0, 0xC2B2AE3D);
  h ^= h >>> 15; h = Math.imul(h, 0x2C1B3C6D); h ^= h >>> 12; h = Math.imul(h, 0x297A2D39); h ^= h >>> 15;
  return h >>> 0;
}
const SALT = 340;
/** The tiles round an anchor: ring 1 then ring 2, each in the order of the tiles' hash. */
function around(anchor) {
  const h = anchor && tileHex(anchor.p, anchor.q, anchor.tile);
  if (!h) return [];
  const r1 = DIRECTIONS.map(([dq, dr]) => ({ q: h.q + dq, r: h.r + dr })), r2 = [];
  for (let i = 0; i < 6; i++) { const [aq, ar] = DIRECTIONS[i], [bq, br] = DIRECTIONS[(i + 1) % 6]; r2.push({ q: h.q + 2 * aq, r: h.r + 2 * ar }, { q: h.q + aq + bq, r: h.r + ar + br }); }
  const order = ring => ring.map(x => ({ x, k: tileHash(x.q, x.r, SALT) })).sort((a, b) => a.k - b.k).map(o => hexTile(o.x));
  return [...order(r1), ...order(r2)];
}
/** The anchors of nation n's stage on `axis`: [{p, q, tile}]. */
export function anchorsOf(g, n, axis, stage) {
  const castles = g?.castles ?? [];
  const home = tileOf(castles.find(c => c.nation === n));
  if (axis === 'territory') {
    const held = castles.filter(c => c.holder === n && c.nation !== n).map(tileOf).filter(Boolean);
    return stage === 'victory' && home ? [...held, home] : held;
  }
  if (axis === 'economy') { const s = tileOf((g?.economy?.sites ?? []).find(x => x.nation === n)); return s ? [s] : []; }
  if (axis === 'exploration') { const m = tileOf(g?.exploration?.marker); return m && (g.exploration.holder === n || stage === 'mid') ? [m] : []; }
  return home ? [home] : [];
}

/**
 * The 'war-living' layer for record `g` and stages `st` (livingStages): `[{p, q, tile, id, n?}]`. `present(p, q, tile)` →
 * the art ids on that tile in the OTHER layers (pathTileState less this layer): an id already standing within 2 tiles of
 * the anchor is not added again, and no tile with big art is used. `buildable(t)` → false for water / mountain. One
 * nation at a time (the stage nearest a win first), so where two would take the same tile the closer one to a win has
 * it (handoff: "同じタイルに重なる場合は、勝利に近い軸の絵を優先"). Pure.
 */
export function livingTiles(g, st, { present = () => [], buildable = () => true } = {}) {
  if (!g || !st) return [];
  const out = [], used = new Set();
  const block = t => { if (t) used.add(keyOf(t.p, t.q, t.tile)); };
  for (const c of g.castles ?? []) block(tileOf(c));
  for (const s of g.economy?.sites ?? []) block(tileOf(s));
  block(tileOf(g.exploration?.marker));
  const ask = t => { try { return present(t.p, t.q, t.tile) ?? []; } catch { return []; } };
  const okLand = t => { try { return buildable(t) !== false; } catch { return true; } };
  const jobs = [];
  for (const axis of st.axes) for (let n = 0; n < NATIONS; n++) {
    const s = st.stage[axis][n];
    if (stageRank(s) < 1) continue;
    jobs.push({ axis, n, s });
  }
  jobs.sort((a, b) => stageRank(b.s) - stageRank(a.s) || AXES.indexOf(a.axis) - AXES.indexOf(b.axis) || a.n - b.n);
  for (const { axis, n, s } of jobs) {
    const want = wantsOf(axis, s);
    if (!want.length) continue;
    for (const anchor of anchorsOf(g, n, axis, s)) {
      const ring = around(anchor);
      const near = new Set();
      for (const t of ring) for (const id of ask(t)) near.add(id);
      for (const e of out) if (ring.some(t => t.p === e.p && t.q === e.q && t.tile === e.tile)) near.add(e.id);
      for (const id of want) {
        if (near.has(id)) continue;
        const t = ring.find(x => !used.has(keyOf(x.p, x.q, x.tile)) && okLand(x) && !ask(x).length);
        if (!t) break;
        used.add(keyOf(t.p, t.q, t.tile)); near.add(id);
        out.push(axis === 'territory' ? { p: t.p, q: t.q, tile: t.tile, id, n } : { p: t.p, q: t.q, tile: t.tile, id });
      }
    }
  }
  return out;
}

// ------------------------------------------------------------------ the pacts on the map
/** A nation's seat: its own flag castle's tile, as a world point {x, y} (castles are posted: drawn through the fog). */
export function seatPoints(g) {
  const out = Array(NATIONS).fill(null);
  for (const c of g?.castles ?? []) if (isNation(c?.nation) && out[c.nation] === null && tileOf(c)) { const h = tileHex(c.p, c.q, c.tile); out[c.nation] = { ...project(h.q, h.r), p: c.p, q: c.q, tile: c.tile }; }
  return out;
}
const pairKey = (a, b) => (a < b ? `${a}:${b}` : `${b}:${a}`);

/**
 * The pact marks of record `g` (pure): `{links, offers, broken, joints, key}` in world points.
 *   links   [{a, b, kind: 'ally'|'truce', left, blink, own, share}] — an alliance or a truce standing now (Pot PR 2: an
 *           alliance's share 20 / 35 / 50, drawn small beside its handshake; null for a truce)
 *   offers  [{a, b, kind, own}] — an offer waiting for its answer (not a joint attack's: that is a pin)
 *   broken  [{a, b, bell, age, by, share}] — a betrayal within BROKEN_TURNS turns (the pact log's `betray`; `share`: the
 *           alliance's voided share, drawn struck out)
 *   joints  [{a, b, castle, arrive, state, at, own, inT}] — the joint attacks: pending (a pin and its turn), came, missed
 * Each with the two seats' points (`ax, ay, bx, by`, and the joint's castle `x, y`).
 */
export function pactLinks(g) {
  const empty = { links: [], offers: [], broken: [], joints: [], key: '' };
  const rec = g?.pact;
  if (!rec || !int(g.turn)) return empty;
  const seats = seatPoints(g), me = g.player, bell = g.turn;
  const pts = (a, b) => (seats[a] && seats[b] ? { ax: seats[a].x, ay: seats[a].y, bx: seats[b].x, by: seats[b].y } : null);
  const links = [], offers = [], broken = [], joints = [];
  for (const p of rec.pacts ?? []) {
    const xy = pts(p.a, p.b);
    if (!xy || bell >= p.end) continue;
    const left = p.end - bell;
    links.push({ a: p.a, b: p.b, kind: p.kind, left, blink: left <= BLINK_LEFT, own: p.a === me || p.b === me, share: p.kind === 'ally' ? p.share ?? null : null, ...xy });
  }
  const linked = new Set(links.map(l => pairKey(l.a, l.b)));
  for (const o of rec.offers ?? []) {
    if (o.kind === 'joint') continue;
    const xy = pts(o.from, o.to);
    if (!xy || linked.has(pairKey(o.from, o.to))) continue;
    offers.push({ a: o.from, b: o.to, kind: o.kind, own: o.from === me || o.to === me, ...xy });
  }
  const seen = new Set();
  for (const x of [...(rec.log ?? [])].reverse()) {
    if (x.kind !== 'betray' || !int(x.bell) || bell - x.bell > BROKEN_TURNS || bell < x.bell) continue;
    const k = pairKey(x.a, x.b);
    if (seen.has(k) || linked.has(k)) continue;
    const xy = pts(x.a, x.b);
    if (!xy) continue;
    seen.add(k);
    broken.push({ a: x.a, b: x.b, by: x.a, bell: x.bell, age: bell - x.bell, own: x.a === me || x.b === me, share: x.share ?? null, ...xy });
  }
  for (const j of rec.joints ?? []) {
    const c = (g.castles ?? []).find(z => z.nation === j.castle), at = c && tileOf(c) ? tileHex(c.p, c.q, c.tile) : null;
    if (!at) continue;
    const pt = project(at.q, at.r);
    joints.push({ id: j.id, a: j.a, b: j.b, castle: j.castle, arrive: j.arrive, state: j.state, inT: j.arrive - bell, own: j.a === me || j.b === me, x: pt.x, y: pt.y });
  }
  const key = JSON.stringify([links.map(l => [l.a, l.b, l.kind, l.blink, l.left <= BLINK_LEFT ? l.left : 0, l.share]), offers.map(o => [o.a, o.b, o.kind]), broken.map(b => [b.a, b.b, b.bell, b.age, b.share]), joints.map(j => [j.id, j.state, j.inT])]);
  return { links, offers, broken, joints, key };
}

/** The traitor's marks and the exile now: `{traitor: {n: turnsLeft}, exiled: {n: turnsLeft}}`. Pure. */
export function statusMarks(g) {
  const rec = g?.pact, out = { traitor: {}, exiled: {} };
  if (!rec || !int(g.turn)) return out;
  for (const [n, until] of Object.entries(rec.traitor ?? {})) if (until > g.turn) out.traitor[n] = until - g.turn;
  if (rec.exiled && isNation(rec.exiled.nation) && rec.exiled.until > g.turn) out.exiled[rec.exiled.nation] = rec.exiled.until - g.turn;
  return out;
}

/** The player's allies now — an alliance, never a truce (r0ze Q-SW2-8 (a)); [] after the result or without pacts. */
export function allyNations(g) {
  const rec = g?.pact, me = g?.player;
  if (!rec || !isNation(me) || g.result || !int(g.turn)) return [];
  return [...new Set((rec.pacts ?? []).filter(p => p.kind === 'ally' && g.turn < p.end && (p.a === me || p.b === me)).map(p => (p.a === me ? p.b : p.a)))].sort((a, b) => a - b);
}

// ------------------------------------------------------------------ the moments (banners, effects, chronicle)
/** The banners' order (handoff PR 4: check > betrayal > exile > last bell > other). */
export const BANNER_ORDER = Object.freeze(['check', 'betray', 'exiled', 'last-bell', 'near', 'pact', 'joint-came', 'joint-missed']);

/**
 * The moments between two goal records (pure; keyed — the page keeps the keys it told). `prevStages` / `stages`: the
 * livingStages answers of the two records (a level crossed upward tells 'near' / 'check' once per nation × path ×
 * level). From the pact log: a betrayal (every one), an alliance (the player's own; another pair only as a map mark),
 * the exile, the last bell, a joint attack judged. `prev` null (the page's first look): nothing is told — the page found
 * it so (fx/README: "nothing for what a page finds when it opens").
 * → `[{key, kind, bell, a?, b?, nation?, path?, left?, late?, out?, prog?, own}]`, oldest first.
 */
export function warEvents(prev, g, prevStages = null, stages = null) {
  const out = [];
  if (!prev || !g?.pact || prev.posted !== g.posted || prev.player !== g.player) return out;
  const me = g.player, seen = new Set((prev.pact?.log ?? []).map(logKey));
  for (const x of g.pact.log ?? []) {
    const key = logKey(x);
    if (seen.has(key)) continue;
    const own = x.a === me || x.b === me;
    if (x.kind === 'betray') out.push({ key, kind: 'betray', bell: x.bell, a: x.a, b: x.b, own, mark: x.mark ?? null, share: x.share ?? null });
    else if (x.kind === 'pact') out.push({ key, kind: 'pact', bell: x.bell, a: x.a, b: x.b, own });
    else if (x.kind === 'exiled') out.push({ key, kind: 'exiled', bell: x.bell, nation: x.a, own: x.a === me });
    else if (x.kind === 'last-bell') out.push({ key, kind: 'last-bell', bell: x.bell, own: true });
    else if (x.kind === 'joint-came' || x.kind === 'joint-missed') out.push({ key, kind: x.kind, bell: x.bell, a: x.a, b: x.b, castle: x.castle, own });
  }
  if (stages && prevStages && prevStages.posted === stages.posted) {
    for (const axis of stages.axes) for (let n = 0; n < NATIONS; n++) {
      const was = prevStages.level?.[axis]?.[n] ?? null, now = stages.level[axis][n];
      if (g.result || rankOf(now) <= rankOf(was) || rankOf(now) < rankOf('near') || (now === 'near' && stages.late?.[axis]?.[n])) continue;
      out.push({ key: `${now}:${axis}:${n}:${g.turn}`, tell: `${now}:${axis}:${n}`, kind: now, bell: g.turn, nation: n, path: axis, left: stages.left[axis][n], late: stages.late?.[axis]?.[n] === true, out: stages.late?.[axis]?.[n] === true && outOfReach(g, n, axis), prog: progressOf(g, n, axis), own: n === me });
    }
  }
  return out.sort((a, b) => a.bell - b.bell);
}
/** A pact log entry's key (stable across looks). */
export const logKey = x => `${x.kind}|${x.bell}|${x.a ?? ''}|${x.b ?? ''}|${x.offer ?? x.pact ?? x.joint ?? ''}`;

/**
 * A moment's place in the banners' order: a check that comes too late for this war (`late`, lateToWin) stands as a 'near' — it is
 * news, not the alarm that outranks a betrayal (leader-countdown-words, Q-V775-1 (a)).
 */
export const bannerRank = e => BANNER_ORDER.indexOf(e?.kind === 'check' && e.late ? 'near' : e?.kind);
/** The one banner of a look's events: the highest in BANNER_ORDER, the player's own first on a tie, then the newest. Pure. */
export function pickBanner(events) {
  const ok = (events ?? []).filter(e => BANNER_ORDER.includes(e.kind) && (e.kind !== 'pact' || e.own) && !(e.kind.startsWith('joint') && !e.own));
  if (!ok.length) return null;
  return [...ok].sort((a, b) => bannerRank(a) - bannerRank(b) || (b.own ? 1 : 0) - (a.own ? 1 : 0) || b.bell - a.bell)[0];
}

/** The words (EN / JA): path names, progress, banners, chronicle lines. */
export const WAR_TEXT = {
  en: {
    path: { territory: 'the flag castles', science: 'science', economy: 'the great work', exploration: 'the marker', diplomacy: 'the council' },
    prog: p => (!p ? '' : 'pct' in p ? `${p.pct}%` : 'held' in p ? `held ${p.held}/${p.hold}` : `${p.k}/${p.need}`),
    you: 'You',
    level: { rising: 'rising', near: 'near a win', check: 'about to win' },
    near: (n, path, prog) => `${n} is closing in on a win by ${path}${prog ? ` (${prog})` : ''}`,
    check: (n, path, left) => (left !== null && left !== undefined ? `${n} wins by ${path} in ${left} turn${left === 1 ? '' : 's'}` : `${n} is one step from a win by ${path}`),
    nearYou: (path, prog) => `You are closing in on a win by ${path}${prog ? ` (${prog})` : ''}`,
    checkYou: (path, left) => (left !== null && left !== undefined ? `You win by ${path} in ${left} turn${left === 1 ? '' : 's'}` : `You are one step from a win by ${path}`),
    // (lane6, playtest problem 6: "in 0 turns" is not yet a win — the result comes once this turn's battles are fought)
    checkNow: (n, path) => `${n} is about to win by ${path}: the result comes soon`,
    checkNowYou: path => `You are about to win by ${path}: not won until the result comes`,
    pending: 'awaiting the result',
    stop: 'Stop the leader — every nation can see it',
    // (r0ze 2026-12-29: science is won by holding the own flag castle after the announcement: what stops it, and what the player has to do)
    stopSci: 'Take its flag castle to stop it', holdSci: 'Hold your own flag castle until then',
    // (leader-countdown-words, Q-V775-1 (a): its turns to a win are longer than the war has left — words, no "Stop the leader")
    //  (r0ze 2026-12-27: "cannot win this way"; and when the ranking at the war's end can still make it the winner, `rank`)
    checkLate: (n, path) => `${n} cannot win by ${path}`,
    checkLateYou: path => `You cannot win by ${path}`,
    late: 'cannot win this way',
    rank: 'may win in the final ranking',
    betray: (a, b) => `${a} betrayed ${b}!`,
    betraySub: m => `The pact is broken — the traitor's mark for ${m} turns`,
    betrayFree: 'The pact is broken — no mark: the betrayed nation is in exile',
    pact: (a, b) => `Alliance: ${a} and ${b}`,
    pactSub: 'Allied nations do not fight and share their sight',
    exiled: n => `${n} is exiled for 10 turns`,
    exiledSub: 'Defence ×0.8 — any alliance with it may be broken without the mark',
    // (2026-12-30: with the player's nation as "You" the line above read "You is exiled")
    exiledYou: 'You are exiled for 10 turns',
    exiledYouSub: 'Defence ×0.8 — any alliance with you may be broken without the mark',
    lastBell: 'The last bell',
    lastBellSub: 'Every pact has ended — from now on it is everyone for themselves',
    jointCame: (a, b) => `${a} came to the joint attack with ${b}`,
    jointMissed: (a, b) => `${a} missed the joint attack with ${b}`,
    turn: k => `Turn ${k}`,
    left: k => `${k} turn${k === 1 ? '' : 's'} left`,
    arrive: k => (k > 0 ? `in ${k}` : 'now'),
    strip: 'Who is close to a win',
  },
  ja: {
    path: { territory: '旗城', science: '科学', economy: '大事業', exploration: '未踏マーカー', diplomacy: '評議会' },
    prog: p => (!p ? '' : 'pct' in p ? `${p.pct}%` : 'held' in p ? `保持 ${p.held}/${p.hold}` : `${p.k}/${p.need}`),
    you: 'あなた',
    level: { rising: '伸びている', near: '勝利に接近', check: '勝利目前' },
    near: (n, path, prog) => `${n}が${path}で勝利に近づいている${prog ? `（${prog}）` : ''}`,
    check: (n, path, left) => (left !== null && left !== undefined ? `${n}が${path}で勝利まであと${left}ターン` : `${n}が${path}で勝利まであと一歩`),
    nearYou: (path, prog) => `あなたが${path}で勝利に近づいています${prog ? `（${prog}）` : ''}`,
    checkYou: (path, left) => (left !== null && left !== undefined ? `あなたの${path}での勝利まであと${left}ターン` : `あなたの${path}での勝利まであと一歩`),
    checkNow: (n, path) => `${n}が${path}で勝利目前：まもなく結果が出ます`,
    checkNowYou: path => `あなたの${path}での勝利は目前：結果が出るまでは決まっていません`,
    pending: '結果待ち',
    stop: '首位を止めよう — どの国にも見えています',
    stopSci: '止めるには、その国の旗の城を取ります', holdSci: 'それまで自分の旗の城を守ると勝ちです',
    checkLate: (n, path) => `${n}は、${path}の道では勝てません`,
    checkLateYou: path => `あなたは、${path}の道では勝てません`,
    late: 'この道では勝てません',
    rank: '最後の順位で勝つかも',
    betray: (a, b) => `${a}が${b}を裏切った！`,
    betraySub: m => `協定は破られた — 裏切り者の印が${m}ターン`,
    betrayFree: '協定は破られた — 相手が追放中のため印はつきません',
    pact: (a, b) => `同盟：${a}と${b}`,
    pactSub: '同盟国は戦わず、視界を共有します',
    exiled: n => `${n}が10ターン追放された`,
    exiledSub: '防御×0.8 — この国との同盟は印なしで破れます',
    exiledYou: 'あなたの国が10ターン追放されました',
    exiledYouSub: '防御×0.8 — あなたの国との同盟は印なしで破れます',
    lastBell: '最後の鐘',
    lastBellSub: 'すべての協定が終わった — ここからは各国が自分のために戦う',
    jointCame: (a, b) => `${a}が${b}との共同攻撃に来た`,
    jointMissed: (a, b) => `${a}は${b}との共同攻撃に来なかった`,
    turn: k => `${k}ターン目`,
    left: k => `あと${k}ターン`,
    arrive: k => (k > 0 ? `あと${k}` : '今'),
    strip: '勝利に近い国',
  },
};

/**
 * A banner's words for event `e` (pure): `{title, sub, tone, nation}` — `name(n)` the nation's name ('You' for the player
 * where the words say so). tone: 'check' | 'betray' | 'exiled' | 'bell' | 'near' | 'pact' (the page's style).
 */
export function bannerWords(e, { name = n => String(n), l = 'en', matchT = null } = {}) {
  const t = WAR_TEXT[l] ?? WAR_TEXT.en;
  const who = n => name(n);
  switch (e?.kind) {
    // (leader-countdown-words, Q-V775-1 (a): a check whose turns to a win are longer than the war — `late` — says so in words,
    //  with its progress instead of "Stop the leader", in the near banner's dress. r0ze 2026-12-27: "cannot win" only when it
    //  is `out`; else the near banner's own words, and that it may win in the final ranking)
    case 'check': return e.late
      ? { title: e.out ? (e.own ? t.checkLateYou(t.path[e.path]) : t.checkLate(who(e.nation), t.path[e.path])) : e.own ? t.nearYou(t.path[e.path], t.prog(e.prog)) : t.near(who(e.nation), t.path[e.path], t.prog(e.prog)), sub: e.out ? t.prog(e.prog) : t.rank, tone: 'near', nation: e.nation }
      : { title: e.left === 0 ? (e.own ? t.checkNowYou(t.path[e.path]) : t.checkNow(who(e.nation), t.path[e.path])) : e.own ? t.checkYou(t.path[e.path], e.left) : t.check(who(e.nation), t.path[e.path], e.left), sub: e.path === 'science' && e.prog?.hold > 0 ? (e.own ? t.holdSci : t.stopSci) : e.own ? t.prog(e.prog) : t.stop, tone: 'check', nation: e.nation };
    case 'near': return { title: e.own ? t.nearYou(t.path[e.path], t.prog(e.prog)) : t.near(who(e.nation), t.path[e.path], t.prog(e.prog)), sub: matchT !== null ? t.turn(matchT) : '', tone: 'near', nation: e.nation };
    case 'betray': return { title: t.betray(who(e.a), who(e.b)), sub: e.mark === 0 ? t.betrayFree : t.betraySub(e.mark ?? 10), tone: 'betray', nation: e.a };
    case 'exiled': return { title: e.own ? t.exiledYou : t.exiled(who(e.nation)), sub: e.own ? t.exiledYouSub : t.exiledSub, tone: 'exiled', nation: e.nation };
    case 'last-bell': return { title: t.lastBell, sub: t.lastBellSub, tone: 'bell', nation: null };
    case 'pact': return { title: t.pact(who(e.a), who(e.b)), sub: t.pactSub, tone: 'pact', nation: null };
    case 'joint-came': return { title: t.jointCame(who(e.b), who(e.a)), sub: '', tone: 'pact', nation: e.b };
    case 'joint-missed': return { title: t.jointMissed(who(e.b), who(e.a)), sub: '', tone: 'near', nation: e.b };
    default: return null;
  }
}

/**
 * (r0ze Q-VSW4-2 (a)) The stills' switch `?war-sight=all` (every nation's land in sight) takes effect ONLY with `?war-seed=N` (never with PR 6's `?seed=N`),
 * the measurement's own save slot — in a normal match it does nothing. `search`: the address's query. Pure.
 */
export function warSightAll(search = '') {
  // (solo-war-p6, r0ze Q-VSW4-2 (a) kept — verify-solo-war-p6 Q-VSW6-4: ONLY ?war-seed=N, the measurement switch; PR 6's ?seed=N
  //  is every challenge / rematch address, a normal match, so a ?seed= address ignores ?war-sight=all)
  try { const q = new URLSearchParams(search); return q.get('war-sight') === 'all' && /^[1-9]\d{0,3}$/.test(q.get('war-seed') ?? ''); } catch { return false; }
}
