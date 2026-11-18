// The living map's cast (workstream 07, living/): what stands and moves on the map BECAUSE a record says so.
//
// One record, one actor. An actor is a plain object that names the record it stands for (`evidence`), where it is on
// the board (`place`), and what the record says of it (how far a building has come, how many troops left, the turn a
// host forms). Nothing here draws, reads the page or knows a clock of its own: `castOf(facts)` is a function of the
// facts it is given (living/facts.mjs reads them from the page), so the same records give the same cast, and a test
// can ask of any actor "which record put you there".
//
// The rules the cast keeps (the owner's words, 2026-10-01: "nobody can tell what any of them is doing"; 2026-10-23:
// no life shown that is not happening, nothing shown that the viewer may not see):
//   - no record, no actor: a building that is done, a host that has formed, a march that has arrived leave the cast;
//   - one actor a record: never a crowd, and every actor can be labelled with what it is doing;
//   - another nation's departure is a seal at the place it left: its actor carries the origin, the size and the
//     arrival turn the public record carries, and NOTHING that points anywhere (no road, no heading, no pace);
//   - what the viewer does not see is not in the cast: another village's work shows only in sight (survey level 3).
import { cartAt, turnMarks } from './carts.mjs';

const clamp01 = x => Math.max(0, Math.min(1, x));
const key = p => `${p.p},${p.q},${p.site ?? `t${p.tile}`}`;

/** The survey level from which another player's living things show (map/survey.mjs L3: in sight). */
export const SIGHT = 3;
/**
 * How a scaffold stands: 0 a staked plot (an item that waits its turn), then the three stages of a building being
 * built by the share of its time gone — its first course, its walls, its roof's timbers. A building being built is
 * never at 0 (people/crowds.mjs BUILDING_FROM: the same rule for the picture).
 */
export const BUILD_STAGES = 4;
export const buildStage = share => Math.min(BUILD_STAGES - 1, 1 + Math.floor(clamp01(share) * (BUILD_STAGES - 1)));

/** The fields an actor of another nation's departure has: all of them, and no other (a test holds this list). */
export const SEAL_FIELDS = Object.freeze(['id', 'kind', 'own', 'faction', 'place', 'troops', 'arriveBell', 'evidence']);

/**
 * The cast for `facts` (living/facts.mjs `readFacts`; every part optional):
 *   now          chain seconds
 *   bell         the turn now; turnShare: how far the turn has run (0..1)
 *   sight(p, q, tile) → the viewer's survey level there (default: in sight)
 *   builds       [{own, p, q, site, tile, slot, item, queued, share, doneAt, bell?, faction?}]
 *   reserve      {p, q, site, tile, faction, units: [{unit, n}]} — the viewer's own village's troops not in a host
 *   workshop     {p, q, site, tile, faction, copies, bps, state, lacking, perHour, dormant, dryBell, dryInput, t0} — the
 *                viewer's own village's workshops at this second (living/workshop.mjs workshopAt), or nothing
 *   hosts        [{id, p, q, tile, unit, troops, faction, forming, fromBell}] — the viewer's own
 *   marches      [{host, hexes, departBell, arriveBell, share, arrived, faction}] — the viewer's own, known to this browser
 *   departures   [{host, p, q, tile, faction, troops, arriveBell}] — public DEPART records of others
 *   carts        [{key, ownerTag, seq, own, faction, cargo, hexes, secs, depart, arriveTs, arriveBell, to}] — caravans on the road
 *                (public), each with its walk (living/carts.mjs); genesisTs: the chain second turn 0 began
 *   threats      [{p, q, site, tile, by: [{faction, troops, x, y}], stances}] — hosts of a nation at war that the
 *                viewer sees standing at the gates of the viewer's own village (living/facts.mjs)
 *   hostsAfar    [{p, q, counts: [6], bell}] — how many hosts of each nation stand in a province the viewer sees
 *                (the rings' public overviews)
 * Returns the actors, own first, in a stable order.
 */
export function castOf(facts = {}) {
  const now = Number(facts.now ?? 0), bell = Number(facts.bell ?? 0), sight = typeof facts.sight === 'function' ? facts.sight : () => SIGHT;
  const out = [];
  for (const b of facts.builds ?? []) {
    if (!(Number(b.doneAt) > now)) continue;                                  // done: the building is the village's now
    if (!b.own && sight(b.p, b.q, b.tile) < SIGHT) continue;                  // another's work, out of sight
    const share = b.queued ? 0 : clamp01(b.share ?? 0);
    out.push({
      id: `build:${key(b)}:${b.slot ?? 0}`, kind: 'build', own: !!b.own, faction: b.faction ?? null,
      place: { p: b.p, q: b.q, site: b.site, tile: b.tile ?? null }, slot: b.slot ?? 0, item: b.item ?? null, queued: !!b.queued,
      share, stage: b.queued ? 0 : buildStage(share), left: Number(b.doneAt) - now, doneAt: Number(b.doneAt),
      // (the turn it is done in, and for an item that waits its place in the line: 1 is next)
      doneBell: Number.isInteger(b.doneBell) ? b.doneBell : null, order: b.queued && Number.isInteger(b.order) ? b.order : 0,
      // (one figure at the one scaffold that is being worked on: an item that waits its turn has a staked plot and nobody at it)
      worker: !b.queued,
      evidence: b.own ? { record: 'Holding.queue', slot: b.slot ?? 0, doneAt: Number(b.doneAt) } : { record: 'BUILD', bell: b.bell ?? null, doneAt: Number(b.doneAt) },
    });
  }
  const r = facts.reserve;
  if (r && (r.units ?? []).some(u => u.n > 0)) {
    const units = r.units.filter(u => u.n > 0).map(u => ({ unit: u.unit, n: u.n }));
    out.push({ id: `reserve:${key(r)}`, kind: 'reserve', own: true, faction: r.faction ?? null, place: { p: r.p, q: r.q, site: r.site, tile: r.tile ?? null }, units, total: units.reduce((a, u) => a + u.n, 0), evidence: { record: 'Holding.reserve' } });
  }
  // the viewer's own workshops (S1): one actor for the village's forge, with how fast it runs and what holds it back
  const w = facts.workshop;
  if (w && w.copies > 0 && ['full', 'short', 'cold'].includes(w.state)) {
    out.push({ id: `workshop:${key(w)}`, kind: 'workshop', own: true, faction: w.faction ?? null, place: { p: w.p, q: w.q, site: w.site, tile: w.tile ?? null },
      copies: w.copies, bps: w.bps, state: w.state, lacking: [...(w.lacking ?? [])], perHour: w.perHour, dormant: !!w.dormant,
      dryBell: w.dryBell ?? null, dryInput: w.dryInput ?? null,
      evidence: { record: 'Holding.production+stores', settledAt: w.t0 ?? null, arms: w.perHour } });
  }
  for (const h of facts.hosts ?? []) {
    if (!h.forming) continue;                                                 // formed: the map's own token stands there
    out.push({ id: `forming:${h.id}`, kind: 'forming', own: true, faction: h.faction ?? null, place: { p: h.p, q: h.q, tile: h.tile }, unit: h.unit, troops: h.troops,
      fromBell: h.fromBell, turnsLeft: Math.max(0, Number(h.fromBell) - bell), share: Number(h.fromBell) - bell <= 1 ? clamp01(facts.turnShare ?? 0) : 0,
      evidence: { record: 'Province.entries', host: String(h.id), state: 'forming', fromBell: h.fromBell } });
  }
  for (const m of facts.marches ?? []) {
    if (m.arrived || !(m.hexes?.length > 1)) continue;
    out.push({ id: `march:${m.host}`, kind: 'march', own: true, faction: m.faction ?? null, unit: Number.isInteger(m.unit) ? m.unit : null, hexes: m.hexes.map(h => ({ q: h.q, r: h.r })), share: clamp01(m.share ?? 0), departBell: m.departBell, arriveBell: m.arriveBell,
      evidence: { record: 'marchbook+Holding.transit', host: String(m.host), arriveBell: m.arriveBell } });
  }
  const mine = new Set((facts.hosts ?? []).map(h => String(h.id)).concat((facts.marches ?? []).map(m => String(m.host))));
  for (const d of facts.departures ?? []) {
    if (mine.has(String(d.host))) continue;                                   // the viewer's own march is the actor above
    if (!(Number(d.arriveBell) > bell)) continue;                             // its arrival turn has come: the seal is opened by the turn, not kept
    if (sight(d.p, d.q, d.tile) < SIGHT) continue;
    out.push({ id: `seal:${d.host}`, kind: 'seal', own: false, faction: d.faction ?? null, place: { p: d.p, q: d.q, tile: d.tile }, troops: d.troops ?? 0, arriveBell: d.arriveBell,
      evidence: { record: 'DEPART', host: String(d.host), arriveBell: d.arriveBell } });
  }
  // caravans on the road (public): where each is on its own recorded walk at this moment (living/carts.mjs)
  for (const c of facts.carts ?? []) {
    const at = cartAt(c.secs, c.depart, now);
    if (at.done) continue;                                                    // arrived: its goods are in the stores, the cart is gone
    out.push({ id: `cart:${c.key}`, kind: 'cart', own: !!c.own, faction: c.faction ?? null, cargo: [...(c.cargo ?? [])], hexes: c.hexes.map(h => ({ q: h.q, r: h.r })), k: at.k, f: at.f,
      marks: turnMarks(c.secs, c.depart, facts.genesisTs ?? 0), arriveBell: c.arriveBell ?? null,
      // (where it goes, as the public feed names it: a village — with its site, by which every village has its name — or a storehouse)
      to: c.to ? { p: c.to.p, q: c.to.q, tile: c.to.tile, kind: c.to.kind ?? null, site: Number.isInteger(c.to.site) ? c.to.site : null } : null,
      evidence: { record: 'caravans.json', ownerTag: String(c.ownerTag), seq: c.seq, arriveTs: c.arriveTs } });
  }
  // a threat at the gates of the viewer's own village: hosts of a nation at war that the viewer sees standing on its
  // tile or the next one. One actor a village; it says who and how many, and where each of them stands (they are
  // seen: nothing here is a guess about where anyone is going)
  for (const t of facts.threats ?? []) {
    if (!(t.by?.length > 0)) continue;
    const factions = [...new Set(t.by.map(b => b.faction))].sort((a, b) => a - b);
    out.push({ id: `threat:${key(t)}`, kind: 'threat', own: true, faction: facts.viewerFaction ?? null, place: { p: t.p, q: t.q, site: t.site, tile: t.tile ?? null },
      factions, troops: t.by.reduce((a, b) => a + (Number(b.troops) || 0), 0), at: t.by.map(b => ({ x: b.x, y: b.y, faction: b.faction, troops: b.troops })),
      evidence: { record: t.stances ? 'Province.entries+nations.json' : 'Province.entries', hosts: t.by.length } });
  }
  // the armies from afar: how many hosts of each nation stand in a province the viewer sees (the public overview).
  // One actor a province; the near view has the hosts themselves and does not draw it
  for (const h of facts.hostsAfar ?? []) {
    const counts = Array.from({ length: 6 }, (_, f) => Number(h.counts?.[f]) || 0);
    if (!counts.some(n => n > 0)) continue;
    out.push({ id: `hosts:${h.p},${h.q}`, kind: 'hosts', own: false, faction: null, place: { p: h.p, q: h.q, tile: null }, counts, evidence: { record: 'overview', bell: h.bell ?? null } });
  }
  return out.sort((a, b) => (a.own === b.own ? 0 : a.own ? -1 : 1) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

/** The evidence of a cast, one line an actor: what a test (or a person) reads to see that nothing is made up. */
export const evidenceOf = cast => cast.map(a => ({ id: a.id, kind: a.kind, own: a.own, place: a.place ?? null, evidence: a.evidence }));

/**
 * TRAIN records that are news: `[{seq, p, q, site, unit, n}]` of those in `trains` (`[{seq, p, q, site, unit, n, at}]`,
 * `at` the chain second the order was taken) that are no older than `fresh` chain seconds and not in `seen` (a Set of
 * seqs, which is added to). A training is over at once by the rules (the troops are in the reserve as the order is
 * taken): this is the one moment it has, played once and never again for the same record.
 */
export function newTrainings(trains = [], { now = 0, seen = new Set(), fresh = 900 } = {}) {
  const out = [];
  for (const t of trains) {
    const k = String(t.seq);
    if (seen.has(k)) continue;
    seen.add(k);
    if (now - Number(t.at) <= fresh && now >= Number(t.at) - 5) out.push({ seq: k, p: t.p, q: t.q, site: t.site, unit: t.unit, n: t.n });
  }
  return out;
}
