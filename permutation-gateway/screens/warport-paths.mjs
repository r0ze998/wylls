// WHERE THE FIVE WAYS TO WIN STAND, for the seat at the Match Port (screens/warport.mjs): what the page's goal card and
// its tabs show a person — the castles, who holds them and for how long, who stands there; what each technology still
// needs; what the great work lacks and whether its road is open; where the expedition's marker is; how the council would
// vote. The Port told one fraction for each way and no more: a seat could not know where the marker stands.
//
// It reads the goal's public record (live.goal(): the very record the page reads) and the provinces, these only as far as
// the seat may know them (`sees`, `standing`). Nothing is written, nothing is an order. PURE of files, clock and network.
import { MATERIALS as WORK_MATERIALS } from './demoeconomy.mjs';
import { MATERIALS as AID_MATERIALS } from './demodiplo.mjs';
import { MILLI } from './rules.mjs';
import { safeCode } from './warport-schema.mjs';
import { hexDistance, tileHex } from '../../permutation-server/web/frontier/fgeo.mjs';
import { SCOUT_UNIT, SIGHT } from '../../permutation-server/web/frontier/map/survey.mjs';
import { SMALL_START } from '../../permutation-server/web/frontier/smallstart.mjs';

const NATIONS = [0, 1, 2, 3, 4, 5], isNation = n => NATIONS.includes(n);
/** Tiles between two places `{p, q, tile}`. */
export const tilesBetween = (a, b) => { const x = tileHex(a.p, a.q, a.tile), y = tileHex(b.p, b.q, b.tile); return hexDistance(x.q, x.r, y.q, y.r); };
/** The great work's `[3, 0, 5]` → `{wood: 3, gold: 5}`: what is there, by name. */
export const named = list => Object.fromEntries(WORK_MATERIALS.map((m, i) => [m.key, list?.[i] ?? 0]).filter(([, n]) => n > 0));
const at = x => (x ? { p: x.p, q: x.q, tile: x.tile } : null);
export const homeOf = s => ({ p: s.me.village[0], q: s.me.village[1], tile: s.me.tile });
export const placeOf = h => ({ p: h.province[0], q: h.province[1], tile: h.tile });

/** `{live, seat, posted}` → the seat's reading of the five ways, over a summary `s` (live.summary()). */
export function createPaths({ live, seat, posted }) {
  const T = b => b - posted;
  /** The seat has the place in sight now, as the page's map counts it: by its village, its armies and its own land. */
  function sees(place, s) {
    return tilesBetween(homeOf(s), place) <= (SMALL_START.sight[s.me.tier] ?? SMALL_START.sight[0])
      || s.me.hosts.some(h => h.state === 1 && tilesBetween(placeOf(h), place) <= (h.unit === SCOUT_UNIT ? SIGHT.scout : SIGHT.host))
      || (s.land?.tiles ?? []).some(x => tilesBetween(x, place) <= SMALL_START.ownTileSight);
  }
  /** The troops on a place by nation, as far as the seat may know: all in sight; else its own, and a castle holder's (`holder`). */
  function standing(place, s, holder = null) {
    const all = sees(place, s), by = new Map();
    for (const e of live.province(place.p, place.q)?.entries ?? []) {
      if (e.state !== 1 || e.tile !== place.tile || !(all || e.faction === seat || e.faction === holder)) continue;
      by.set(e.faction, (by.get(e.faction) ?? 0) + Math.floor(e.troops / MILLI));
    }
    return [...by].sort((a, b) => a[0] - b[0]).map(([nation, troops]) => ({ nation, troops }));
  }
  /** The turn of the match a place counts from at the earliest (`countFrom` of its rules: the War's castles 40, its marker 20), as `countsFrom`; nothing where it counts from the capture on. */
  const countsFrom = rules => (rules.countFrom > 0 ? { countsFrom: rules.countFrom } : {});
  /** `heldTurns`: the turns that count toward `holdTurns` for a nation that holds a castle not its own (its own never counts; none counts before `countsFrom`). */
  const castles = s => s.goal.castles.map(c => ({ nation: c.nation, p: c.p, q: c.q, tile: c.tile, holder: c.holder,
    ...(isNation(c.holder) && c.holder !== c.nation ? { heldTurns: Math.max(0, s.turn - Math.max(c.since, posted + (s.goal.rules.countFrom ?? 0))) } : {}), standing: standing(c, s, c.holder) }));

  /** The armies on the march to the marker the seat holds, as the page warns its holder of them; nobody else is told, and none that has not left. */
  const inbound = x => (x.inbound ?? []).filter(i => i.moving !== false).map(i => ({ nation: i.nation, troops: i.troops, ...(Number.isInteger(i.arrive) ? { arriveTurn: T(i.arrive) } : {}) }));

  /** Rival armies that can reach the seat's road, the ones the page's "Risky" line names: the first two on the march to it, and the largest standing near it. */
  const risky = risk => { const going = risk.filter(x => Number.isInteger(x.arrive)).sort((a, b) => a.arrive - b.arrive), near = risk.filter(x => !Number.isInteger(x.arrive)).sort((a, b) => b.troops - a.troops);
    return [...going.slice(0, 2), ...near.slice(0, 1)].map(x => ({ nation: x.nation, troops: x.troops, ...(Number.isInteger(x.arrive) ? { arriveTurn: T(x.arrive) } : {}) })); };

  /**
   * (r0ze 2026-12-29, the War's `holdBells`) The last technology needed only announces the win: the nation then has to hold its own flag castle for
   * `holdTurns` turns in a row. `announced`: every nation that has, the turns it has held since, and the turn it wins at as long as nobody takes the
   * castle (`winTurn`; null while another nation holds it: the count is gone). Nothing in a world where the technologies win at once.
   */
  const scienceHold = ({ rules, announced = [] }) => (rules.holdBells > 0
    ? { holdTurns: rules.holdBells, announced: announced.map(x => ({ nation: x.nation, heldTurns: x.held, winTurn: x.winAt === null ? null : T(x.winAt) })) } : {});

  function paths(s) {
    const g = s.goal, e = g.economy, x = g.exploration, road = e?.roads?.find(r => r.own) ?? null, stops = x?.legs ?? [], found = g.mapChanges?.finds ?? [];
    // (`arriveBy`: an army that arrives later cannot hold the place long enough before the last turn; a castle is held from the turn of the arrival, the marker from the turn after it)
    const last = g.war.rules.matchBells;
    return {
      territory: { need: g.need, holdTurns: g.rules.holdBells, ...countsFrom(g.rules), arriveBy: last - g.rules.holdBells, heldLong: NATIONS.map(n => g.progress.find(p => p.nation === n)?.capturedLong ?? 0) },
      ...(g.science ? { science: { need: g.science.rules.need, ...scienceHold(g.science), techs: g.science.techs.map(t => ({ tech: t.id, name: t.key, cost: t.cost, given: t.pledged, known: t.known, knownBy: [...t.knownBy] })) } } : {}),
      ...(e ? { economy: { need: named(e.rules.cost), delivered: named(e.delivered), lack: named(e.lack), load: e.rules.capacity, onRoad: e.onRoad, onRoadMax: e.rules.maxOnRoad,
        roadTurns: road?.turns ?? null, blocked: (road?.blocked ?? []).map(b => ({ nation: b.nation, troops: b.troops, p: b.p, q: b.q, tile: b.tile })), ...(road && !road.blocked.length ? { risk: risky(road.risk ?? []) } : {}) } } : {}),
      ...(x ? { exploration: { marker: at(x.marker), holdTurns: x.rules.holdBells, ...countsFrom(x.rules), arriveBy: last - x.rules.holdBells - 1, minTroops: x.rules.minTroops, holder: x.holder, heldTurns: x.held, ...(x.marker ? { standing: standing(x.marker, s) } : {}),
        ...(stops.length > 1 ? { stops: stops.map(at) } : {}), ...(x.holder === seat ? { inbound: inbound(x) } : {}),
        // (what the page's map draws near the marker once a nation has held it)
        ...(found.length ? { finds: found.map(f => ({ what: f.kind, ...at(f), ...(f.kind === 'vein' ? { holder: f.owner ?? null } : { taken: f.taken !== null }) })) } : {}) } } : {}),
    };
  }

  /** The world council beyond its next meeting and the requests the Port gives already. (`wars`: `why` a mediation would be refused now, `again` the turn the pair may be mediated from.) */
  function council(s) {
    const d = s.goal.diplomacy;
    if (!d) return {};
    const r = d.rules, last = d.sessions?.at(-1), meetings = [];
    if (Number.isInteger(d.nextSession)) for (let k = T(d.nextSession); k <= s.goal.war.rules.matchBells; k += r.sessionEvery) meetings.push(k);
    return { needVotes: r.needVotes, needInRow: r.needStreak, meetings, chosen: isNation(d.streak?.nation) ? { nation: d.streak.nation, inRow: d.streak.count } : null,
      ...(last ? { last: { turn: T(last.bell), chosen: last.chosen, votes: NATIONS.map(n => last.votes?.[n] ?? null) } } : {}),
      leaning: NATIONS.map(n => (n === seat ? null : d.leaning?.[n] ?? null)), opinions: NATIONS.map(n => (n === seat ? null : d.opinions?.[n] ?? 0)),
      favour: d.favour?.[seat] ?? 0, favourPerVote: r.favourPerVote, votesBoughtMax: r.maxSpend, vote: d.pledge?.vote ?? null, bought: d.pledge?.buy ?? 0,
      wars: (d.wars ?? []).filter(w => w.a !== seat && w.b !== seat).map(w => ({ a: w.a, b: w.b, ...(w.why ? { why: safeCode(w.why) } : {}), ...(Number.isInteger(w.again) ? { again: T(w.again) } : {}) })) };
  }
  /** An aid request's material by name (the world gives its number). */
  const aidMaterial = mat => AID_MATERIALS[mat]?.key ?? null;
  return { sees, standing, castles, paths, council, aidMaterial };
}
