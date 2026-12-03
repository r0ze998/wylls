// LOCAL PLAY, TEST-ONLY — the WIN-STATE DIGEST for AI residents (civbench-impl, 2026-11-29; owner answers Q-CB-1 (a),
// Q-CB-2 (b)+(a), inbox 2026-11-29-1216-r0ze-1200-answers.md; plan reports/civbench-mcp-plan.md §2 P1/P2).
//
// What it is: the world's goals (the launcher's flag-keeps judge, local-play-world-goals.mjs) told to ONE resident as
// its own player view shows them — the 「世界の目標」 card (hud/worldgoals.mjs) under the fog of war (map/fog.mjs). It is
// pushed into every turn's observation of an AI resident (⑬ `--goals`, the loopback MCP's get_village_status with
// WYLLS_MCP_WORLD_GOALS=1), so a resident that never asks still sees it (CivBench's failure was not asking).
//
// The SAME fog as the page and the operator war AI (Q-CB-1 a): each flag keep goes through local-play-operator-goals.mjs
// `flagSight` (what the operator AI already uses, #203) over the resident's keeps as map/fog.mjs `fogKeeps` gives them
// (local-play-operator-march.mjs `residentSeenKeeps`). On top, the card's own two rules (hud/worldgoals.mjs seenFlag):
//   - (#198 / verify-pr198, the pre-join leak) a resident WITHOUT a village sees nothing but the public posting: every
//     flag keep by its place alone (`seen: 'never'`), whatever its keeps map says — the page makes its fog view only
//     once the viewer has a village;
//   - (LP13-11) a flag keep the judge says the resident's OWN nation holds is told live (its holder, timer and siege):
//     telling a player that its own nation holds a keep leaks nothing of others.
// The nations line (captured / held-long counts) and the achievements are public on the card, so they are told as is.
// Another nation's `reachAt` is never told (the card does not show it); the resident's own nation's turns to the need are.
// Not carried over from the card (smaller sight, never larger): LP14-3's "lost flag" row (the capture notice the page
// shows when its own nation lost a flag keep) — a lost flag keep here is told as fogKeeps remembers it.
//
// Warnings (P2, computed by code, never by the model; only these four kinds):
//   own-flag-contested   a flag keep the resident's nation holds is under siege by another nation (live)
//   own-keep-sieged      another keep its nation holds (not a flag keep) is under siege, as its fog shows it
//   rival-near-need      a nation (not its own) holds ≥ need − 1 captured flag keeps (operator-goals closeRivals)
//   hold-ends-soon       a captured flag keep in sight reaches its hold time within SOON_TURNS (anyone's: its own
//                        nation's and others')
// PURE except `createGoalsEyes` (public herald reads + the launcher's judge read, loopback only). KEY-FREE.
import { flagSight, closeRivals, readGoals } from './local-play-operator-goals.mjs';
import { keepsOf, warRings, residentSeenKeeps, createResidentFog } from './local-play-operator-march.mjs';
import { createHerald } from '../../../permutation-server/web/frontier/herald.mjs';

export const DIGEST_SCHEMA = 'wylls-world-goals-digest/1';
/** A captured flag keep in sight whose hold time ends within this many turns is a warning. */
export const SOON_TURNS = 12;
const NATIONS = 6;
const nation = f => Number.isInteger(f) && f >= 0 && f < NATIONS;
const int = Number.isSafeInteger;
const key = (p, q) => `${p},${q}`;

/**
 * The digest for one resident. `answer`: the judge's `GET …/goals/state` body (or null); `faction`: the resident's
 * nation (null before it joined); `hasVillage`: whether it has a first village (the page's fog view needs one);
 * `seenKeeps`: Map "p,q" → keep as fogKeeps gives it for this resident; `bell`: the turn it observed.
 * → `{schema, on: true, turn, round, need, holdTurns, own, flags, nations, achievements, warnings, fog}` or
 *   `{schema, on: false, why}` (no judge, no posting yet, an answer it cannot read).
 */
export function goalsDigest({ answer, faction = null, hasVillage = false, seenKeeps = null, bell = null }) {
  const fk = answer?.flagKeeps;
  if (!answer || answer.ok !== true || answer.kind !== 'world-goals') return Object.freeze({ schema: DIGEST_SCHEMA, on: false, why: 'the world\'s goals were not read' });
  if (!fk) return Object.freeze({ schema: DIGEST_SCHEMA, on: false, why: 'no round of flag keeps is posted yet' });
  const me = nation(faction) ? faction : null;
  // (#198: before a village nothing is in sight — the posting alone, as the card shows it then)
  const sight = flagSight({ answer, faction: me ?? -1, seenKeeps: hasVillage && me !== null ? seenKeeps : new Map() });
  if (!sight) return Object.freeze({ schema: DIGEST_SCHEMA, on: false, why: 'the world\'s goals answer is not readable' });
  const turn = int(bell) ? bell : int(answer.bell) ? answer.bell : null;
  const judge = new Map((fk.flags ?? []).filter(f => f && int(f.p) && int(f.q)).map(f => [key(f.p, f.q), f]));
  const flags = sight.flags.map(s => {
    const j = judge.get(key(s.p, s.q)) ?? {};
    // (LP13-11: the resident's own nation's flag keep, by the judge's holder — only with a village, as the card)
    const ownLive = hasVillage && me !== null && j.holder === me;
    const seen = ownLive ? 'live' : s.seen;
    const holder = ownLive ? me : s.holder;
    const contender = ownLive ? (nation(j.contender) && j.contender !== me ? j.contender : null) : s.contender;
    const progress = ownLive ? Number(j.progress ?? 0) : s.progress;
    const required = seen === 'live' && nation(contender) ? Number(j.required ?? 0) : null;
    const start = nation(holder) && holder === s.nation;
    // (the card's timer: live rows only, captured flag keeps only — a starting flag keep has none)
    const holdTurnsLeft = seen === 'live' && !start && nation(holder) && int(j.longAt) && turn !== null ? Math.max(0, j.longAt - turn) : null;
    return Object.freeze({ p: s.p, q: s.q, drawnFor: s.nation, seen, holder, start, contender, siege: nation(contender) ? Object.freeze({ progress, required }) : null, holdTurnsLeft });
  });
  const ownRow = me === null ? null : (fk.progress ?? []).find(x => x?.nation === me) ?? null;
  const own = ownRow ? Object.freeze({ nation: me, held: ownRow.held, captured: ownRow.captured, capturedLong: ownRow.capturedLong,
    turnsToNeed: int(ownRow.reachAt) && turn !== null ? Math.max(0, ownRow.reachAt - turn) : null }) : null;
  const achievements = (Array.isArray(answer.achievements) ? answer.achievements : []).filter(a => a && int(a.round) && int(a.bell) && Array.isArray(a.nations))
    .map(a => Object.freeze({ round: a.round, turn: a.bell, nations: Object.freeze(a.nations.filter(nation)) }));
  const warnings = warningsOf({ flags, nations: sight.nations, need: sight.need, faction: me, seenKeeps: hasVillage ? seenKeeps : null, flagKeys: new Set(flags.map(f => key(f.p, f.q))) });
  return Object.freeze({ schema: DIGEST_SCHEMA, on: true, turn, round: sight.round, need: sight.need, holdTurns: sight.holdBells, nation: me, hasVillage: !!hasVillage,
    own, flags: Object.freeze(flags), nations: sight.nations, achievements: Object.freeze(achievements), warnings,
    fog: hasVillage ? 'flag keeps in sight are live; seen before = last-known holder only (no timer, no siege); never seen = place only. Nations\' counts are public.' : 'no village yet: the public posting only (every flag keep by its place), as the page shows it before a first village.' });
}

/** The four warning kinds (see the header), most urgent first. Pure. */
export function warningsOf({ flags, nations, need, faction, seenKeeps, flagKeys }) {
  const out = [];
  if (nation(faction)) {
    for (const f of flags) if (f.holder === faction && nation(f.contender)) out.push(Object.freeze({ kind: 'own-flag-contested', p: f.p, q: f.q, by: f.contender, progress: f.siege?.progress ?? null, required: f.siege?.required ?? null }));
    for (const [k, kp] of seenKeeps ?? []) {
      if (flagKeys.has(k) || !kp || kp.fog === 'memory' || kp.holder !== faction || !nation(kp.contender) || kp.contender === faction) continue;
      out.push(Object.freeze({ kind: 'own-keep-sieged', p: kp.p, q: kp.q, by: kp.contender, progress: Number(kp.progress ?? 0), required: int(kp.requiredBells) ? kp.requiredBells : null }));
    }
  }
  for (const r of [...closeRivals({ nations, need }, faction)].sort((a, b) => a - b)) {
    const x = nations.find(n => n.nation === r);
    out.push(Object.freeze({ kind: 'rival-near-need', nation: r, captured: x?.captured ?? null, need }));
  }
  for (const f of flags) if (int(f.holdTurnsLeft) && f.holdTurnsLeft <= SOON_TURNS) out.push(Object.freeze({ kind: 'hold-ends-soon', p: f.p, q: f.q, holder: f.holder, mine: f.holder === faction, turnsLeft: f.holdTurnsLeft }));
  return Object.freeze(out);
}

/** One line for a log: what changed is said, not each turn's numbers (the digest's shape, numbers kept). Pure. */
export function digestLine(d) {
  if (!d?.on) return { on: false, why: d?.why ?? null };
  return { on: true, round: d.round, need: d.need, own: d.own ? { captured: d.own.captured, capturedLong: d.own.capturedLong, turnsToNeed: d.own.turnsToNeed } : null,
    flags: d.flags.map(f => `${f.p},${f.q}:${f.seen}:${f.holder ?? '-'}${nation(f.contender) ? `!${f.contender}` : ''}${int(f.holdTurnsLeft) ? `@${f.holdTurnsLeft}` : ''}`),
    nations: d.nations.map(n => `${n.nation}:${n.captured}/${n.capturedLong}`), warnings: d.warnings.map(w => w.kind) };
}

/**
 * The eyes that make the digest live, for a resident process (⑬) or the loopback MCP server: the judge's answer from
 * the launcher (`goalsUrl`, loopback `/goals-world/<port>/goals/state` only — readGoals refuses anything else), at most
 * every 3 s, and the keeps a page reads (herald control + the ring overviews within reach of the resident's villages),
 * at most once per turn. One fog memory per wallet (the page's device memory: gone with the process).
 * `look({wallet, faction, villages: [{p, q, tile, tier}], bell})` → digest. Reads only; nothing is signed or sent.
 * `lookCtx(same)` → the digest's own arguments `{answer, faction, hasVillage, seenKeeps, bell}` (item ㉒: every win path,
 * local-play-win-paths.mjs, is made from them). `nationView` (item ㉒, off by default): when the plain answer carries
 * `research` (PR #375's judge), the answer is read again as `?nation=<faction>` — the asking nation's research totals,
 * exactly the page card's read (#375 hud/research.mjs researchQuery). A judge whose answer has no research is never
 * asked with a query (main's judge answers `?nation=<0-5>` in every world since #375; without research the second read
 * would add nothing).
 */
export function createGoalsEyes({ herald: base, goalsUrl, fetch: f = (...a) => globalThis.fetch(...a), nowMs = () => Date.now(), nationView = false }) {
  const herald = createHerald({ base, fetch: f });
  const fogs = new Map(), homeRings = new Set();
  let goals = null, goalsAt = -Infinity, keeps = new Map(), control = null, keepsBell = null, keepsRings = '';
  const ring = (p, q) => Math.max(Math.abs(p), Math.abs(q), Math.abs(p + q));
  let mineAt = -Infinity, mine = null, mineOf = null;
  async function lookCtx({ wallet, faction, villages = [], bell = null }) {
    if (nowMs() - goalsAt >= 3000) { goalsAt = nowMs(); goals = await readGoals(goalsUrl, { fetch: f }); }
    let answer = goals;
    if (nationView && goals?.research && nation(faction)) {
      if (mineOf !== faction || nowMs() - mineAt >= 3000) { mineAt = nowMs(); mineOf = faction; mine = await readNationGoals(goalsUrl, faction, { fetch: f }); }
      if (mine) answer = mine;
    }
    const hasVillage = villages.length > 0;
    if (!answer || !hasVillage || !nation(faction)) return { answer, faction, hasVillage, seenKeeps: null, bell };
    for (const v of villages) if (int(v.p) && int(v.q)) homeRings.add(ring(v.p, v.q));
    const rk = [...homeRings].sort((a, b) => a - b).join(',');
    if (keepsBell !== bell || keepsRings !== rk) {
      try {
        const c = await herald.control();
        if (c.ok) {
          const overviews = new Map();
          for (const r of warRings(c.control, homeRings)) { const o = await herald.overview2(r); if (o.ok) overviews.set(r, o); }
          keeps = keepsOf(c.control, overviews); control = c.control; keepsBell = bell; keepsRings = rk;
        }
      } catch { /* the last keeps read stay (a smaller, older sight) */ }
    }
    const fog = fogs.get(wallet) ?? fogs.set(wallet, createResidentFog()).get(wallet);
    const territory = (control?.provinces ?? []).filter(c => c.control === faction).map(c => ({ p: c.p, q: c.q }));
    const seen = residentSeenKeeps(keeps, { villages: villages.filter(v => int(v.tile)), hosts: [], territory, faction, fog });
    return { answer, faction, hasVillage, seenKeeps: seen, bell };
  }
  return { look: async a => goalsDigest(await lookCtx(a)), lookCtx };
}

/**
 * (item ㉒) The judge's answer for one nation: `<goalsUrl>?nation=<0-5>` (PR #375's query; loopback judge URL only, as
 * readGoals). → the answer, or null (anything else: refused, unread).
 */
export async function readNationGoals(url, faction, { fetch: f = (...a) => globalThis.fetch(...a) } = {}) {
  if (!nation(faction) || typeof url !== 'string' || !/^http:\/\/(127\.0\.0\.1|localhost):\d{4,5}\/goals-world\/\d{5}\/goals\/state$/.test(url)) return null;
  try {
    const r = await f(`${url}?nation=${faction}`, { signal: AbortSignal.timeout(4000) });
    if (!r.ok) return null;
    const j = await r.json();
    return j?.ok === true && j.kind === 'world-goals' ? j : null;
  } catch { return null; }
}

/** The launcher's judge URL for the world behind a loopback world proxy `herald`, on the launcher `origin`; or null. */
export function goalsUrlFor(origin, herald) {
  let o, h;
  try { o = new URL(String(origin)); h = new URL(String(herald)); } catch { return null; }
  const loop = u => u.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(u.hostname) && /^\d{4,5}$/.test(u.port);
  if (!loop(o) || !loop(h) || !/^\d{5}$/.test(h.port)) return null;
  return `http://${o.hostname}:${o.port}/goals-world/${h.port}/goals/state`;
}
