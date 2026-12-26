// WHAT A PLAYER IS TOLD OF THE ARMIES AT ITS CASTLES (lane 6, playtest problem 3 of 2026-12-26: a nation's own castle fell in
// 83–99 % of the matches, "there was no warning", and of the army that had stood in it nothing was said).
//   inboundOf   the AI nations' hosts on their way to a flag castle the nation holds, as far as its people may see them. The
//               rule is the one for a column that could reach one's village, word for word (map/fog.mjs FOG_RULES.incomingTurns,
//               fogIncoming): told once it sets out in the nation's sight, or at most that many turns before it arrives. A
//               rival's march at the unexplored marker is told the same way since Q-LP43-2 (a), and one at a caravan road
//               since Q-LP41-3 (a). Another PERSON's march stays sealed (a room): the caller leaves it out.
//   stoodOf     what became of the hosts that stood where a battle was fought: how many there were, how many are left, and
//               whether they held, fell back, went home into the reserve, or are gone.
// Display only: who fights, who sees what on the map and what is lost are as they were. Pure.

/** How a host that stood in a battle came out of it, by the kernel's fate of its fighter. */
export const STOOD = Object.freeze({ Stays: 'held', Withdrew: 'moved', Bounced: 'home', Retreated: 'home', Destroyed: 'gone' });

/**
 * `marches` the AI hosts on the road `[{nation, host, troops, depart, arrive, from: {p, q, tile}, dest: {p, q, tile}}]`,
 * `castles` the flag castles with their holders, `nation` who is told, `now` the turn, `turns` FOG_RULES.incomingTurns,
 * `sees(place)` whether the place is in the nation's sight now, `guard(castle)` the nation's troops on a castle.
 * → `[{host, nation, troops, arrive, castle: {nation, p, q, tile}, guard}]`, the first to arrive first.
 */
export function inboundOf({ marches, castles, nation, now, turns, sees = () => false, guard = () => 0 }) {
  const out = [];
  for (const m of marches) {
    if (m.nation === nation || m.arrive < now || !(m.troops > 0)) continue;
    const c = castles.find(x => x.holder === nation && x.p === m.dest.p && x.q === m.dest.q && x.tile === m.dest.tile);
    if (!c || !(m.arrive - now <= turns || sees(m.from))) continue;
    out.push({ host: m.host, nation: m.nation, troops: m.troops, arrive: m.arrive, castle: { nation: c.nation, p: c.p, q: c.q, tile: c.tile }, guard: guard(c) });
  }
  return out.sort((a, b) => a.arrive - b.arrive || a.nation - b.nation || (a.host < b.host ? -1 : 1));
}

/**
 * `residents`, `arrivals` the fighters that went into the clash (rules kernel arguments: `{id, faction, unit, tile, troops}`,
 * thousandths), `fighters` what came out (`{id, arrival, engaged, troops, fate: {kind, tile?}}`), `foes(a, b)` whether two
 * nations fight. → one entry a host that stood there, fought, and lost troops or its place:
 * `[{host, nation, unit, had, left, end, tile, by: [nations]}]` (whole troops).
 */
export function stoodOf({ residents, arrivals, fighters, foes = (a, b) => a !== b, whole = m => Math.floor(m / 1000) }) {
  const out = [], isNation = n => Number.isInteger(n) && n >= 0 && n < 6;
  for (const f of residents) {
    const x = fighters.find(y => !y.arrival && BigInt(y.id) === BigInt(f.id));
    if (!x?.engaged || !isNation(f.faction)) continue;
    const end = STOOD[x.fate.kind] ?? 'held', left = end === 'gone' ? 0 : whole(x.troops), had = whole(f.troops);
    if (end === 'held' && left >= had) continue;
    const by = [...new Set([...arrivals, ...residents].filter(y => y.tile === f.tile && isNation(y.faction) && foes(f.faction, y.faction)).map(y => y.faction))].sort((a, b) => a - b);
    out.push({ host: String(f.id), nation: f.faction, unit: f.unit, had, left, end: left > 0 ? end : 'gone', tile: f.tile, by });
  }
  return out;
}
