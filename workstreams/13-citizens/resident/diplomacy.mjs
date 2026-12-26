// ⑬ resident: its DIPLOMATIC MEMORY (p3-ai-residents-diplomacy-polish, 2026-12-24). What a resident remembers of the
// other nations — who raided it, who sieged or took its keeps, who pressed its border, who traded with it, who is being
// hit by the same enemy — as one small number per neighbour that fades over peaceful turns, and a stance read from it:
// rival | wary | neutral | cordial | ally. The stance shapes the resident's own candidates (applyDiplomacy, laid over
// personality.mjs's weights the same way) and its chronicle voice (narrator.mjs: who it speaks about, and how).
// KEY-FREE and pure: no import, no file, no socket, no clock, no random number. The state is plain JSON.
//
// OFF by default: a resident with no `diplomacy` in its state decides and speaks exactly as before. The world has no
// pact order: a stance is the resident's own leaning, never an agreement, and a weight never lifts a hold.
//
// How it compares with what open 4X games do (links in reports/p3-ai-residents-diplomacy-polish-1224.md):
//   Freeciv   ai/default/daidiplomacy.c: per player a `love` value, moved by incidents (dai_incident_*: a war declared,
//             a nuclear strike) and reduced by a percentage of itself every turn (`love_coeff`). One number, incidents,
//             decay — the model used here, except that the decay here is a fixed step: a grudge has an end, and the
//             turn it ends can be said in advance;
//   Unciv     logic/civilization/diplomacy/DiplomacyManager.kt: a table of named modifiers (DeclaredWarOnUs,
//             StealingTerritory, SharedEnemy, …), each with its own value, most of them fading per turn; the sum gives
//             the relationship level (Unforgivable … Ally).
//             Richer to read ("why does it hate me"), heavier to keep: here the last few incidents are kept in a ring
//             for the reason, the sum in one number;
//   0 A.D.    simulation/ai/petra/diplomacyManager.js: no number per incident; it re-reads the present each time (who is
//             strongest, whom to ask for or betray an alliance, tributes). Cheapest, but a raid is not remembered as one.
//   (A decay by chance — a die rolled each turn per memory — was not considered further: it cannot be replayed.)
// Chosen: Freeciv's one number with incidents and a steady decay (deterministic, a few bytes), Unciv's bounded list of
// reasons beside it, and 0 A.D.'s "enemy of my enemy" as an incident of its own (`shared-enemy`).
//
// Bounds (DIPLOMACY_LIMITS): at most 8 neighbours, 8 incidents each, 32 incident keys remembered against a second
// count, nothing older than 72 turns. A full state is under 4 KiB.

export const DIPLOMACY_SCHEMA = 'ws13-diplomacy-v1';
export const STANCES = Object.freeze(['rival', 'wary', 'neutral', 'cordial', 'ally']);
export const DIPLOMACY_LIMITS = Object.freeze({ neighbors: 8, eventsPerNeighbor: 8, seen: 32, windowBells: 72, scoreMax: 600 });
/** What an incident adds to the neighbour's number (hundredths; below 0: a grievance). */
export const EVENT_POINTS = Object.freeze({ raid: -260, siege: -300, capture: -400, encroach: -70, threat: -60, trade: 70, aid: 120, 'shared-enemy': 90 });
/** The incident kinds the world can tell (`shared-enemy` is the memory's own, made from a third party's war). */
export const EVENT_KINDS = Object.freeze(['raid', 'siege', 'capture', 'encroach', 'threat', 'trade', 'aid']);
const HOSTILE = new Set(['raid', 'siege', 'capture', 'encroach', 'threat']);
const VIOLENT = new Set(['raid', 'siege', 'capture']);
/** A number at or under `rival` is a rival, at or under `wary` wary, at or over `cordial` cordial, at or over `ally` an ally. */
export const STANCE_AT = Object.freeze({ rival: -200, wary: -60, cordial: 60, ally: 200 });
/** Points a grievance fades by in a peaceful turn (a raider holds a grudge, a scholar forgives); goodwill fades the same for all. */
export const GRUDGE_DECAY = Object.freeze({ default: 10, raider: 6, fortifier: 8, expansionist: 12, scholar: 15 });
export const GOODWILL_DECAY = 5;

const int = Number.isInteger;
const nationOk = n => int(n) && n >= 0 && n < 64;
const clamp = x => Math.max(-DIPLOMACY_LIMITS.scoreMax, Math.min(DIPLOMACY_LIMITS.scoreMax, Math.round(x)));
const archName = a => (typeof a === 'string' && Object.hasOwn(GRUDGE_DECAY, a) && a !== 'default' ? a : 'default');

/** An empty memory. */
export const freshDiplomacy = (world = null) => ({ schema: DIPLOMACY_SCHEMA, world: world ?? null, bell: null, neighbors: {}, seen: [], floor: null, hurt: null });

/** A memory fit to read: the same object when it is one, else null (absent, another schema, broken: the caller's default). */
export function readDiplomacy(state) {
  if (!state || typeof state !== 'object' || state.schema !== DIPLOMACY_SCHEMA || !state.neighbors || typeof state.neighbors !== 'object' || Array.isArray(state.neighbors)) return null;
  return state;
}

const faded = (score, turns, archetype) => {
  if (!(turns > 0) || !score) return score;
  return score < 0 ? Math.min(0, score + GRUDGE_DECAY[archName(archetype)] * turns) : Math.max(0, score - GOODWILL_DECAY * turns);
};
const stanceOfScore = s => (s <= STANCE_AT.rival ? 'rival' : s <= STANCE_AT.wary ? 'wary' : s >= STANCE_AT.ally ? 'ally' : s >= STANCE_AT.cordial ? 'cordial' : 'neutral');

/** The neighbour's number at turn `bell` (faded since its last incident); 0 for a nation never met. */
export function scoreOf(state, other, { bell, archetype = null } = {}) {
  const n = readDiplomacy(state)?.neighbors?.[other];
  if (!n || !Number.isFinite(n.score)) return 0;
  return faded(n.score, int(bell) && int(n.at) ? bell - n.at : 0, archetype);
}
/** The stance toward `other` at turn `bell`: one of STANCES ('neutral' without a memory). */
export const stanceToward = (state, other, opts = {}) => stanceOfScore(scoreOf(state, other, opts));

/**
 * Every neighbour remembered, the strongest feeling first:
 * `[{nation, score, stance, grievances, favours, last, weakened, sharedEnemy}]` — `grievances` / `favours`: incidents
 * still in the window; `weakened`: it lost something to someone within the window; `sharedEnemy`: the nation it is
 * being hit by that this resident also has a grievance with (or null).
 */
export function relations(state, { bell, archetype = null } = {}) {
  const st = readDiplomacy(state);
  if (!st) return [];
  const live = e => !int(bell) || bell - e.bell <= DIPLOMACY_LIMITS.windowBells;
  return Object.entries(st.neighbors).map(([k, n]) => {
    const evs = (n.events ?? []).filter(live), score = scoreOf(st, k, { bell, archetype });
    const shared = [...evs].reverse().find(e => e.kind === 'shared-enemy' && nationOk(e.via));
    return { nation: Number(k), score, stance: stanceOfScore(score), grievances: evs.filter(e => HOSTILE.has(e.kind)).length, favours: evs.filter(e => !HOSTILE.has(e.kind)).length,
      last: int(n.at) ? n.at : null, weakened: int(n.weakAt) && (!int(bell) || bell - n.weakAt <= DIPLOMACY_LIMITS.windowBells / 3), sharedEnemy: shared ? shared.via : null };
  }).sort((x, y) => (Math.abs(y.score) - Math.abs(x.score)) || (x.nation - y.nation));
}

/**
 * The resident's posture at turn `bell`: `{threat, rival, rivals, wary, friends, weakenedRival, coalition, hurt, thawing}`.
 *   threat         1 with a rival, 0.5 with only wary neighbours, else 0;
 *   rival          the nation it likes least among its rivals (null: none); `rivals` / `wary` / `friends`: nations;
 *   weakenedRival  a rival or wary neighbour that lost something lately (the one to pile onto), or null;
 *   coalition      `{with, against}`: a cordial neighbour or ally being hit by a nation this resident has a grievance with;
 *   hurt           `{bell, by, kind}`: the last raid, siege or capture against it, within the window (else null);
 *   thawing        a nation with a grievance still remembered whose stance is back to neutral or better (or null).
 */
export function posture(state, { bell, archetype = null } = {}) {
  const rel = relations(state, { bell, archetype });
  const rivals = rel.filter(r => r.stance === 'rival').sort((x, y) => (x.score - y.score) || (x.nation - y.nation));
  const wary = rel.filter(r => r.stance === 'wary'), friends = rel.filter(r => r.stance === 'cordial' || r.stance === 'ally');
  const foes = new Set([...rivals, ...wary].map(r => r.nation));
  const weak = [...rivals, ...wary].find(r => r.weakened) ?? null;
  const co = friends.find(r => r.sharedEnemy !== null && foes.has(r.sharedEnemy)) ?? null;
  const st = readDiplomacy(state), h = st?.hurt;
  const hurt = h && int(h.bell) && (!int(bell) || bell - h.bell <= DIPLOMACY_LIMITS.windowBells) ? { bell: h.bell, by: h.by, kind: h.kind } : null;
  const thaw = rel.find(r => r.grievances > 0 && r.favours === 0 && r.stance === 'neutral') ?? null;
  return { threat: rivals.length ? 1 : wary.length ? 0.5 : 0, rival: rivals[0]?.nation ?? null, rivals: rivals.map(r => r.nation), wary: wary.map(r => r.nation), friends: friends.map(r => r.nation),
    weakenedRival: weak ? weak.nation : null, coalition: co ? { with: co.nation, against: co.sharedEnemy } : null, hurt, thawing: thaw ? thaw.nation : null };
}

const keyOf = e => (typeof e.id === 'string' && e.id ? e.id.slice(0, 80) : `${e.bell}:${e.kind}:${e.from}:${e.to}`);

/**
 * The memory after the world's incidents: a NEW object (the one given is not changed).
 *   me        the resident's own nation;
 *   bell      the turn now;
 *   world     (optional) the world's key: a memory of another world starts empty;
 *   events    `[{bell, kind, from, to, id?}]` — `from` did it, `to` suffered or received it; kinds: EVENT_KINDS.
 *             An incident already counted (the same `id`, or the same turn, kind and pair) is not counted twice; one
 *             older than the window, of a kind not known, or between a nation and itself is left out.
 * What an incident does:
 *   against me            the doer's number falls (raid, siege, capture, encroach, threat) or rises (trade, aid);
 *   by me, friendly       the receiver's number rises by half (a trade has two sides);
 *   between two others    (raid, siege, capture) the victim is `weakened`; if the doer is someone I have a grievance
 *                         with, the victim's number rises (`shared-enemy`); if the victim is, the doer's rises by half.
 */
export function noteEvents(state, { me, bell, world = null, archetype = null, events = [] } = {}) {
  const prev = readDiplomacy(state);
  // (`said` / `news`: the runner's own notes beside the memory — the posture it last told, and the nation its news is about)
  const st = prev && (world === null || world === undefined || prev.world === null || prev.world === world) ? JSON.parse(JSON.stringify(prev)) : freshDiplomacy(world);
  if (world !== null && world !== undefined) st.world = world;
  if (!Array.isArray(st.seen)) st.seen = [];
  if (!nationOk(me) || !int(bell)) return st;
  const W = DIPLOMACY_LIMITS.windowBells;
  const of = n => (st.neighbors[n] ??= { score: 0, at: null, events: [] });
  const add = (n, pts, e, extra = {}) => {
    const x = of(n);
    x.score = clamp(faded(x.score, e.bell - (int(x.at) ? x.at : e.bell), archetype) + pts);
    x.at = Math.max(e.bell, int(x.at) ? x.at : e.bell);
    (x.events ??= []).push({ bell: e.bell, kind: e.kind, ...extra });
  };
  const list = (Array.isArray(events) ? events : []).filter(e => e && EVENT_KINDS.includes(e.kind) && int(e.bell) && e.bell <= bell && bell - e.bell <= W && nationOk(e.from) && nationOk(e.to) && e.from !== e.to)
    .map(e => ({ bell: e.bell, kind: e.kind, from: e.from, to: e.to, key: keyOf(e) })).sort((x, y) => (x.bell - y.bell) || (x.key < y.key ? -1 : x.key > y.key ? 1 : 0));
  // (a feed tells its whole recent history again every turn. `seen`: [turn, key] of the last incidents counted; `floor`:
  //  the latest turn a key was dropped from it for room — an incident no later than that cannot be told from one already
  //  counted, so it is left out: a busy war may lose a late telling, never count a raid twice)
  const known = new Set(st.seen.map(x => x[1])), floor = int(st.floor) ? st.floor : null;
  for (const e of list) {
    if (known.has(e.key) || (floor !== null && e.bell <= floor)) continue;
    known.add(e.key); st.seen.push([e.bell, e.key]);
    if (e.to === me) {
      add(e.from, EVENT_POINTS[e.kind], e);
      if (VIOLENT.has(e.kind) && (!st.hurt || e.bell >= st.hurt.bell)) st.hurt = { bell: e.bell, by: e.from, kind: e.kind };
    } else if (e.from === me) {
      if (!HOSTILE.has(e.kind)) add(e.to, Math.round(EVENT_POINTS[e.kind] / 2), e);
    } else if (VIOLENT.has(e.kind)) {
      const doer = faded(st.neighbors[e.from]?.score ?? 0, e.bell - (st.neighbors[e.from]?.at ?? e.bell), archetype);
      const victim = faded(st.neighbors[e.to]?.score ?? 0, e.bell - (st.neighbors[e.to]?.at ?? e.bell), archetype);
      if (st.neighbors[e.to] || doer <= STANCE_AT.wary) of(e.to).weakAt = e.bell;
      if (doer <= STANCE_AT.wary) add(e.to, EVENT_POINTS['shared-enemy'], { ...e, kind: 'shared-enemy' }, { via: e.from });
      else if (victim <= STANCE_AT.wary) add(e.from, Math.round(EVENT_POINTS['shared-enemy'] / 2), { ...e, kind: 'shared-enemy' }, { via: e.to });
    }
  }
  // the bounds: old incidents out, a neighbour with nothing left out, the faintest out first when there are too many
  st.seen.sort((x, y) => (x[0] - y[0]) || (x[1] < y[1] ? -1 : x[1] > y[1] ? 1 : 0));
  const dropped = st.seen.splice(0, Math.max(0, st.seen.length - DIPLOMACY_LIMITS.seen));
  if (dropped.length) st.floor = Math.max(floor ?? 0, dropped.at(-1)[0]);
  for (const [k, n] of Object.entries(st.neighbors)) {
    n.events = (n.events ?? []).filter(e => bell - e.bell <= W).slice(-DIPLOMACY_LIMITS.eventsPerNeighbor);
    if (int(n.weakAt) && bell - n.weakAt > W) delete n.weakAt;
    if (!n.events.length && !int(n.weakAt) && scoreOf(st, k, { bell, archetype }) === 0) delete st.neighbors[k];
  }
  const keys = Object.keys(st.neighbors);
  if (keys.length > DIPLOMACY_LIMITS.neighbors) {
    keys.sort((x, y) => (Math.abs(scoreOf(st, y, { bell, archetype })) - Math.abs(scoreOf(st, x, { bell, archetype }))) || (Number(x) - Number(y)));
    for (const k of keys.slice(DIPLOMACY_LIMITS.neighbors)) delete st.neighbors[k];
  }
  if (st.hurt && bell - st.hurt.bell > W) st.hurt = null;
  st.bell = bell;
  return st;
}

// ------------------------------------------------------------------ the feeds (what a person's page also shows)
/** How often a warning that stays up counts again, in turns. */
const WARNING_EVERY = Object.freeze({ siege: 12, threat: 24 });
/**
 * The page's own warnings (permutation-gateway local-play-goals-digest.mjs warningsOf: obs.worldGoals.warnings) as
 * incidents against `me`: a siege of its flag keep or keep by `by`; a rival one flag keep from the need (`threat`).
 * A warning that stays up counts once every 12 (24) turns, not every turn.
 */
export function eventsFromWarnings(warnings, { me, bell } = {}) {
  if (!Array.isArray(warnings) || !nationOk(me) || !int(bell)) return [];
  const out = [];
  for (const w of warnings) {
    if ((w?.kind === 'own-flag-contested' || w?.kind === 'own-keep-sieged') && nationOk(w.by) && w.by !== me) out.push({ bell, kind: 'siege', from: w.by, to: me, id: `siege:${w.by}:${w.p},${w.q}:${Math.floor(bell / WARNING_EVERY.siege)}` });
    else if (w?.kind === 'rival-near-need' && nationOk(w.nation) && w.nation !== me) out.push({ bell, kind: 'threat', from: w.nation, to: me, id: `threat:${w.nation}:${Math.floor(bell / WARNING_EVERY.threat)}` });
  }
  return out;
}
/**
 * The public keep events (the herald's conquest day files as the page's digest reads them — screens/digest.mjs
 * digestEvents: `{kind: 'contest'|'taken'|'castle', bell, from, to}`, or the raw `keep_contest` / `keep_taken`): `from`
 * holds and loses, `to` contends and gains — so the doer is `to`. Every pair is told (a third party's war matters too).
 */
export function eventsFromConquest(events) {
  const out = [];
  for (const e of Array.isArray(events) ? events : []) {
    const kind = { contest: 'siege', keep_contest: 'siege', taken: 'capture', keep_taken: 'capture', castle: 'capture' }[e?.kind];
    if (!kind || !int(e.bell) || !nationOk(e.from) || !nationOk(e.to) || e.from === e.to) continue;
    out.push({ bell: e.bell, kind, from: e.to, to: e.from, id: `${kind}:${e.to}>${e.from}:${int(e.p) ? e.p : ''},${int(e.q) ? e.q : ''}:${e.bell}` });
  }
  return out;
}

// ------------------------------------------------------------------ the reactions (weights over the candidates)
// Added to a candidate's score, after the archetype's own weights (personality.mjs; the scale is there). `threat`
// weights are scaled by the posture's threat (1 a rival, 0.5 only wary neighbours); `calm` weights apply with a friend
// and nobody to fear. A candidate that names a nation — `meta.against` (an order that harms it) or `meta.with` (one that
// helps or trades with it) — is weighed by the stance toward that nation: `weakened` on top for a rival or wary
// neighbour that just lost something (pile on), `coalition` for the nation a friend is being hit by.
// (Of today's orders — brain.mjs — only a march names a nation, the holder of the castle it goes to (local/war.mjs): a
//  village's orders, land, research and the wide land name none, and nothing names one it would help.)
export const REACTIONS = Object.freeze({
  default: Object.freeze({ threat: Object.freeze({ muster: 0.3, train: 0.2 }), calm: Object.freeze({}),
    against: Object.freeze({ rival: 0.3, wary: 0.1, cordial: -0.4, ally: -1 }), with: Object.freeze({ rival: -0.6, wary: -0.2, cordial: 0.2, ally: 0.3 }), weakened: 0.1, coalition: 0.2, reserve: 1 }),
  // a raider answers a blow: an army at once, a host formed to carry it, and the weakened first
  raider: Object.freeze({ threat: Object.freeze({ train: 0.6, muster: 1.0, expedition: 0.4 }), calm: Object.freeze({}),
    against: Object.freeze({ rival: 1.0, wary: 0.4, cordial: -0.2, ally: -0.8 }), with: Object.freeze({ rival: -1.0, wary: -0.4, cordial: 0.1, ally: 0.2 }), weakened: 0.6, coalition: 0.2, reserve: 1 }),
  // an expansionist retaliates on the border: spearmen beside its settlers, and the land between pressed
  expansionist: Object.freeze({ threat: Object.freeze({ train: 1.0, tile: 0.3, expedition: 0.3, wideclaim: 0.2 }), calm: Object.freeze({ tile: 0.2 }),
    against: Object.freeze({ rival: 0.7, wary: 0.2, cordial: -0.4, ally: -1 }), with: Object.freeze({ rival: -0.8, wary: -0.2, cordial: 0.3, ally: 0.4 }), weakened: 0.5, coalition: 0.3, reserve: 1 }),
  // a fortifier turns inward: stone, a trained guard before the next building, and its deep reserve spent on both
  fortifier: Object.freeze({ threat: Object.freeze({ muster: 0.9, train: 0.6, build: Object.freeze({ Stone: 0.4 }) }), calm: Object.freeze({}),
    against: Object.freeze({ rival: 0.2, wary: 0, cordial: -0.6, ally: -1.2 }), with: Object.freeze({ rival: -0.8, wary: -0.2, cordial: 0.3, ally: 0.4 }), weakened: 0, coalition: 0.3, reserve: 0.5 }),
  // a scholar arms reluctantly, favours its friends, and looks for a coalition against whoever troubles them both
  scholar: Object.freeze({ threat: Object.freeze({ train: 0.9, muster: 1.0 }), calm: Object.freeze({ research: 0.3, apply: 0.2 }),
    against: Object.freeze({ rival: 0.1, wary: -0.1, cordial: -0.8, ally: -1.5 }), with: Object.freeze({ rival: -1.2, wary: -0.3, cordial: 0.6, ally: 0.9 }), weakened: 0, coalition: 0.5, reserve: 1 }),
});
const reactionOf = a => REACTIONS[typeof a === 'string' && Object.hasOwn(REACTIONS, a) ? a : 'default'];
const round2 = x => Math.round(x * 100) / 100;

/** A goal as held under the memory's posture: with a rival, an archetype may spend its reserve (`reserve` < 1). The SAME object otherwise. */
export function goalUnder(goal, state, { bell, archetype = null } = {}) {
  if (!goal || !readDiplomacy(state) || !int(bell)) return goal;
  const k = reactionOf(archetype).reserve;
  if (k === 1 || posture(state, { bell, archetype }).threat < 1) return goal;
  return Object.freeze({ ...goal, reserve: Math.round(goal.reserve * k) });
}

/**
 * The memory's weights over `candidates` (brain.mjs localCandidates' list; changed in place: score and why).
 * → the weights applied, for the log (`['threat:train', 'against:3']`); [] without a memory or with nothing to react to.
 * Held candidates keep their hold.
 */
export function applyDiplomacy(candidates, state, { bell, archetype = null, resourceOf = () => null } = {}) {
  if (!readDiplomacy(state) || !Array.isArray(candidates) || !int(bell)) return [];
  const R = reactionOf(archetype), P = posture(state, { bell, archetype });
  const calm = P.threat === 0 && P.friends.length > 0;
  const applied = [];
  const lift = (c, w, what, words) => { if (!w) return; c.score = round2(c.score + w); c.why = `${c.why} — diplomacy: ${words} ${w > 0 ? '+' : ''}${w}`; applied.push(what); };
  for (const c of candidates) {
    const against = c.meta?.against, withN = c.meta?.with;
    if (nationOk(against)) {
      const s = stanceToward(state, against, { bell, archetype });
      let w = R.against[s] ?? 0;
      if ((s === 'rival' || s === 'wary') && P.weakenedRival === against) w += R.weakened;
      if (P.coalition?.against === against) w += R.coalition;
      lift(c, round2(w), `against:${against}`, `${s} nation ${against}`);
      continue;
    }
    if (nationOk(withN)) { const s = stanceToward(state, withN, { bell, archetype }); lift(c, R.with[s] ?? 0, `with:${withN}`, `${s} nation ${withN}`); continue; }
    const table = P.threat > 0 ? R.threat : calm ? R.calm : null;
    if (!table) continue;
    let w = 0, what = c.kind;
    if (c.kind === 'build') { const r = resourceOf(c.order?.fields?.item); w = table.build?.[r] ?? 0; what = `build:${r}`; }
    else if (c.kind === 'tile') w = c.meta?.purpose === 'growth' ? table.tile ?? 0 : 0;
    else w = typeof table[c.kind] === 'number' ? table[c.kind] : 0;
    if (P.threat > 0) lift(c, round2(w * P.threat), `threat:${what}`, P.rival !== null ? `a rival (nation ${P.rival})` : `wary of nation ${P.wary[0]}`);
    else lift(c, w, `calm:${what}`, `at peace beside nation ${P.friends[0]}`);
  }
  return applied;
}

// ------------------------------------------------------------------ the voice's context (narrator.mjs)
/** The contexts a chronicle line can carry, and the event kinds each fits. */
export const CONTEXT_KINDS = Object.freeze({
  retaliation: Object.freeze(['train', 'muster', 'land']),
  standoff: Object.freeze(['muster', 'build', 'train']),
  comeback: Object.freeze(['land', 'build', 'muster']),
  coalition: Object.freeze(['stance', 'research', 'harvest', 'build', 'train']),
  thaw: Object.freeze(['stance', 'harvest', 'build', 'research']),
});
/**
 * What the memory adds to a line about `event` (`{kind, other?}`): `{name, other, foe?}` or null.
 *   retaliation  arming or moving while the nation that struck it is still a rival (`other`: that nation);
 *   comeback     building or taking land again after a keep was lost (`other`: who took it);
 *   standoff     a guard or a wall while a rival or wary neighbour stands at the border;
 *   coalition    a friend being hit by the same enemy (`other`: the friend, `foe`: the enemy);
 *   thaw         a grievance that has faded back to neutral.
 * A stance line (`event.other` given) only takes a context about that nation.
 */
export function diplomaticContext(state, event, { bell, archetype = null } = {}) {
  if (!readDiplomacy(state) || !event || !int(bell)) return null;
  const P = posture(state, { bell, archetype }), k = event.kind, about = nationOk(event.other) ? event.other : null;
  const fits = (name, other) => CONTEXT_KINDS[name].includes(k) && nationOk(other) && (about === null || about === other);
  const struckBy = P.hurt && P.rivals.includes(P.hurt.by) ? P.hurt.by : null;
  if (P.hurt?.kind === 'capture' && fits('comeback', P.hurt.by) && k !== 'muster') return { name: 'comeback', other: P.hurt.by };
  if (struckBy !== null && fits('retaliation', struckBy)) return { name: 'retaliation', other: struckBy };
  const facing = P.rival ?? P.wary[0] ?? null;
  if (facing !== null && fits('standoff', facing)) return { name: 'standoff', other: facing };
  if (P.hurt && fits('comeback', P.hurt.by)) return { name: 'comeback', other: P.hurt.by };
  if (P.coalition && fits('coalition', P.coalition.with)) return { name: 'coalition', other: P.coalition.with, foe: P.coalition.against };
  if (P.thawing !== null && fits('thaw', P.thawing)) return { name: 'thaw', other: P.thawing };
  return null;
}
/** `event` with its context (a new object), or `event` itself when the memory adds nothing. */
export function withContext(event, state, opts = {}) {
  const c = diplomaticContext(state, event, opts);
  return c ? { ...event, context: c } : event;
}
/** The nation a stance line should be about when the memory has someone on its mind (the strongest feeling), else null. */
export function stanceFocus(state, { bell, archetype = null } = {}) {
  const r = relations(state, { bell, archetype }).find(x => x.stance !== 'neutral');
  return r ? { other: r.nation, stance: r.stance } : null;
}
