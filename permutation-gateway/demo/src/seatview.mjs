// A rival seat's view of a war, for a ruler someone brought in (the local bridge). Pure: the goal record, the world's
// summary and the pact log, cut down to what that seat can use. No persona, no "who rules this seat", no other seat's
// guesses, no free text — nation names, closed kinds and numbers only.
//
// The same shape is what the bridge's get_match_state returns. The page builds it; the bridge does not invent it.

export const NATION_NAMES = Object.freeze(['Aster', 'Borealis', 'Cinder', 'Dunmar', 'Ember', 'Fjordal']);
const EVENT_KINDS = new Set(['pact', 'truce', 'extend', 'betray', 'decline', 'accept', 'joint', 'joint-came', 'joint-missed', 'gift', 'say', 'expire', 'exiled', 'last-bell']);
const PATHS = new Set(['territory', 'science', 'economy', 'exploration', 'diplomacy']);

const num = n => (Number.isInteger(n) ? n : null);
const nation = n => (Number.isInteger(n) && n >= 0 && n < 6 ? n : null);

/** One pact-log line the seat may read. Anything with a free-text field is dropped. */
function eventOf(e, i, posted) {
  if (!e || !EVENT_KINDS.has(e.kind)) return null;
  const turn = num(e.bell) === null || num(posted) === null ? null : e.bell - posted;
  const out = { seq: i + 1, turn: turn ?? 0, kind: e.kind };
  const a = nation(e.a), b = nation(e.b);
  if (a !== null) out.a = a;
  if (b !== null) out.b = b;
  if (num(e.share) !== null) out.share = e.share;
  if (nation(e.castle) !== null) out.castle = e.castle;
  if (num(e.phrase) !== null && e.phrase >= 1 && e.phrase <= 12) out.phrase = e.phrase;
  if (PATHS.has(e.path)) out.path = e.path;
  return out;
}

/**
 * `goal`: live.goal(). `summary`: live.summary() (the viewer's; only the seat's own village is copied out of
 * `neighbours`). `seat`: the nation the bridge claimed. `log`: live.pactLog(). `pace`: live.seatPace(seat) (seat-pace:
 * the built-in rulers' march pace — `{nextMarchTurn, marchFrom, marchEvery}`), or null.
 * `facts`: what seatfacts.mjs adds — the marches it can send and what they come to, the ways to win, the pact buttons
 * with their reasons, what became of its orders — or null while that part is not loaded (the state is then the short one).
 * → the seat's state, or null when `seat` is not a nation.
 */
export function seatView({ goal, summary, seat, log = [], pace = null, facts = null } = {}) {
  if (nation(seat) === null) return null;
  const g = goal ?? {}, posted = num(g.posted), turn = posted === null ? 0 : (num(g.turn) ?? posted) - posted;
  const pact = g.pact ?? {};
  // (turns are turns of the match everywhere in the state, never the world's own count)
  const T = b => (num(b) === null || posted === null ? 0 : b - posted), F = facts ?? {}, D = F.diplomacy ?? {};
  const castles = (g.castles ?? []).map((c, i) => ({
    nation: c.nation, p: num(c.p) ?? 0, q: num(c.q) ?? 0, tile: num(c.tile) ?? 0, holder: c.holder === null || c.holder === undefined ? null : nation(c.holder), ...(F.castles?.[i] ?? {}),
  })).filter(c => nation(c.nation) !== null);
  const mine = (summary?.neighbours ?? []).find(n => n.nation === seat) ?? null;
  const hosts = (mine?.hosts ?? []).map(h => {
    const id = typeof h.id === 'string' && /^[0-9]{1,20}$/.test(h.id) ? h.id : null;
    return id ? { id, troops: num(h.troops) ?? 0, tile: num(h.tile) ?? 0, province: Array.isArray(h.province) ? [num(h.province[0]) ?? 0, num(h.province[1]) ?? 0] : [0, 0] } : null;
  }).filter(Boolean);
  const offers = (pact.offers ?? []).filter(o => o.to === seat).map(o => ({
    id: num(o.id) ?? 0, from: nation(o.from) ?? 0, kind: o.kind === 'truce' || o.kind === 'joint' ? o.kind : 'ally',
    ...(num(o.share) !== null ? { share: o.share } : {}), ...(nation(o.castle) !== null ? { castle: o.castle } : {}),
    ...(num(o.arrive) !== null ? { arriveTurn: T(o.arrive) } : {}), ...(num(o.expires) !== null ? { expiresTurn: T(o.expires) } : {}), ...(D.offers?.[o.id] ?? {}),
  }));
  const yours = (pact.offers ?? []).filter(o => o.from === seat && nation(o.to) !== null).map(o => ({ id: num(o.id) ?? 0, to: o.to, kind: o.kind === 'truce' || o.kind === 'joint' ? o.kind : 'ally', expiresTurn: T(o.expires) }));
  const joints = (pact.joints ?? []).filter(j => j.state === 'pending' && (j.a === seat || j.b === seat)).map(j => ({ id: num(j.id) ?? 0, with: nation(j.a === seat ? j.b : j.a) ?? 0, castle: nation(j.castle), arriveTurn: T(j.arrive) }));
  const pacts = (pact.pacts ?? []).map(p => ({
    id: num(p.id) ?? 0, a: nation(p.a) ?? 0, b: nation(p.b) ?? 0, kind: p.kind === 'truce' ? 'truce' : 'ally', endTurn: T(p.end),
    ...(num(p.share) !== null ? { share: p.share } : {}),
  }));
  const won = !!g.result && Array.isArray(g.result.nations) && g.result.nations.includes(seat);
  return {
    v: 1,
    match: { turn, turnsTotal: num(g.war?.rules?.matchBells) ?? 75, phase: g.result ? 'ended' : 'open' },
    you: { nation: seat, nationName: NATION_NAMES[seat], village: Array.isArray(mine?.village) ? mine.village.slice(0, 3) : null, hosts,
      // (seat-pace) the first turn a march order is taken: not before marchFrom, then one march every marchEvery turns
      ...(num(pace?.nextMarchTurn) !== null ? { nextMarchTurn: pace.nextMarchTurn, marchFrom: num(pace.marchFrom), marchEvery: num(pace.marchEvery) } : {}),
      ...(F.you ?? {}), ...(F.onTheWay ? { onTheWay: F.onTheWay } : {}) },
    castles,
    ...(F.marches ? { marches: F.marches } : {}),
    ...(F.race ? { race: F.race } : {}),
    ...(F.ways ? { ways: F.ways } : {}),
    nations: [0, 1, 2, 3, 4, 5].map(n => ({
      nation: n,
      castles: castles.filter(c => c.holder === n).length,
      ...(F.tiles ? { tiles: num(F.tiles[n]) ?? 0 } : {}),
      traitorUntil: num(pact.traitor?.[n]) === null ? null : T(pact.traitor[n]),
      exiledUntil: pact.exiled?.nation === n ? T(pact.exiled.until) : null,
      fulfillmentRate: num(pact.rep?.[n]?.rate),
      matchesPlayed: num(pact.rep?.[n]?.matches) ?? 0,
    })),
    diplomacy: { pacts, offersToYou: offers, offersFromYou: yours, jointsPending: joints,
      ...(D.allowed ? { allowed: D.allowed } : {}), ...(D.exileVote ? { exileVote: D.exileVote } : {}), ...(D.rules ? { rules: D.rules } : {}) },
    events: (log ?? []).map((e, i) => eventOf(e, i, posted ?? 0)).filter(Boolean),
    ...(F.news ? { news: F.news } : {}),
    result: g.result ? { outcome: won ? 'won' : 'lost' } : null,
  };
}

/** Who ruled each seat, once the match is over. `rulers[n]` and `personas[n]` from the goal record. Null before the end. */
export function seatResult(goal, seat) {
  const g = goal ?? {}, rulers = g.pact?.rulers;
  if (!g.result || !Array.isArray(rulers)) return { ended: false, turn: num(g.posted) === null ? 0 : (num(g.turn) ?? 0) - g.posted, turnsLeft: null };
  const view = seatView({ goal, seat, summary: null, log: [] });
  const identities = rulers.map((kind, nation) => {
    const k = kind === 'human' || kind === 'agent' || kind === 'builtin' ? kind : 'builtin';
    const persona = k === 'builtin' && typeof g.pact?.personas?.[nation] === 'string' ? g.pact.personas[nation] : null;
    return { nation, kind: k, ...(persona ? { persona } : {}) };
  });
  return { ended: true, outcome: view?.result?.outcome ?? 'lost', winners: (g.result.nations ?? []).filter(n => nation(n) !== null), identities };
}
