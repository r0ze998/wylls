// Who is looking, for the survey (map/survey.mjs): the anchors of the page's
// viewer read out of what the page already holds. Nothing is fetched here.
//
//   villages       the viewer's Holdings (provisional or final), by tier
//   hosts          the viewer's hosts standing in the provinces the page has loaded
//                  (a host on the road gives no sight until it has arrived, a host that is
//                  forming up none until the turn it stands from)
//   candidates     the sites of an open ticket (their tiles come from the terrain)
//   explored       the tiles of the viewer's own Explore records: the one a Holding
//                  still carries, and the EXPLORE events of the chronicle
//   destinations   where the viewer's own marches go (the march book of this browser)
//   routes         the tiles of the route of each march of the viewer's that has arrived (UX design 14.4)
//   board          the viewer's own records for the board's painters (map/board.mjs boardRecords): its hosts, the
//                  host its character leads, its marches, the active village at work
import { hostParts } from '../faddr.mjs';
import { tileHex } from '../fgeo.mjs';
import { boardRecords, isStanding } from './board.mjs';
import { hostOfHolding, hostsIn } from '../fland.mjs';
import { activeHolding } from '../fstate.mjs';
import { worldOf } from './world.mjs';
import { knowsCartography, L3 } from './survey.mjs';
import { smallStartOf, smallSight } from '../smallstart.mjs';

const int = Number.isInteger;

/** The survey's input for `fs` (the page state): see survey.mjs createSurveyor. */
export function surveyInput(fs, { terrainOf = null, ready = true, scope = null } = {}) {
  const mode = fs?.mode ?? 'play';
  // The world's own extent and, for a sparse world, its seeded rings (map/world.mjs): never the length of the
  // record's `rings`, which is 1 for a world that seeds ring 128 alone.
  const world = fs?.world ?? worldOf(fs?.record);
  const ringsOpen = world.ringsOpen, sparse = world.seeded ? { seeded: world.seeded } : {};
  if (mode !== 'play') return { mode, ringsOpen, ...sparse };
  const holdings = (fs.holdings ?? []).filter(h => h && int(h.p) && int(h.q) && int(h.tile));
  // (cartography, Q-ERA-E-3 (a): a village of the viewer's whose techs in effect include it sees one tile further; the
  //  herald's holding carries its research mask non-enumerable, herald.mjs `researchMask`)
  // (small-start, owner r0ze 2026-12-10 11:15 — the walletless demo: a Hamlet sees 1 tile, 7 tiles in all; each tile the
  //  viewer owns sees round it too, `sample.smallStart.ownTileSight` — smallstart.mjs)
  const small = smallStartOf(fs);
  const villages = holdings.map(h => ({ p: h.p, q: h.q, tile: h.tile, tier: h.tier ?? 0, state: h.state ?? null, ...(small ? { sight: smallSight(h.tier ?? 0, small) } : {}), ...(knowsCartography(h.researchMask ?? null, h.faction) ? { cartography: true } : {}) }));
  const hosts = [], hostIds = [];
  for (const env of fs.provinces?.values?.() ?? []) {
    const pv = env?.province;
    if (!pv?.entries) continue;
    for (const h of holdings) for (const row of hostsIn(pv, h, fs.nowBell ?? 0)) {
      hostIds.push(String(row.id));
      // (a host sees once it stands: one that is still forming up, mustered for the next turn, is not yet of the
      // roster and watches nothing; map/board.mjs isStanding)
      if (isStanding(row, fs.nowBell ?? 0)) hosts.push({ p: pv.p, q: pv.q, tile: row.tile, unit: row.unit });
    }
  }
  const stage = fs.land?.stage ?? (fs.citizen ? 'joined' : 'none');
  const candidates = stage === 'ticket' ? (fs.land?.ticket?.sites ?? []).map(s => {
    const tile = terrainOf?.(s.p, s.q)?.sites?.[s.site];
    return { p: s.p, q: s.q, site: s.site, tile: int(tile) ? tile : null };
  }) : [];
  const mine = id => { const h = hostParts(id); return !!h && holdings.some(o => o.p === h.p && o.q === h.q && o.site === h.site); };
  const explored = [];
  for (const h of holdings) {
    const e = h.explore;
    if (e?.state && int(e.p) && int(e.q)) for (const t of Array.from(e.tiles ?? [])) if (int(t)) explored.push({ p: e.p, q: e.q, tile: t });
  }
  for (const x of fs.chronicle ?? []) {
    const r = x.record ?? x;
    if (r.name !== 'EXPLORE' || !mine(r.host_id)) continue;
    for (const t of Array.from(r.tiles ?? []).slice(0, Number(r.n ?? 0))) explored.push({ p: Number(r.p), q: Number(r.q), tile: Number(t) });
  }
  const destinations = (fs.marches ?? []).map(m => m?.dest).filter(d => d && int(d.p) && int(d.q) && int(d.tile)).map(d => ({ p: d.p, q: d.q, tile: d.tile }));
  // (fix-loop9, LP9-2: a kept expedition that STAYS in the wide land is the viewer's own host standing there — it sees
  //  from its tile like any host (a destination alone is only "seen before"): loop-play9, the province where 1,189 of
  //  the viewer's own troops held a keep was blank parchment, its keep not drawn. Not once it is followed off the tile.)
  for (const m of fs.marches ?? []) {
    const x = m?.expedition;
    if (!x || x.stage !== 'settled' || x.fate !== 'stays' || !x.dest || !int(x.dest.p) || !int(x.dest.q) || !int(x.dest.tile)) continue;
    if (x.hold?.outcome === 'lost' && x.hold.why === 'gone') continue;
    hosts.push({ p: x.dest.p, q: x.dest.q, tile: x.dest.tile, unit: 0 });
  }
  const a = activeHolding(fs);
  // the viewer's own records for the board (map/board.mjs); a host whose seal is open sees from its destination
  let board = null;
  try { board = boardRecords(fs); } catch { board = null; }
  for (const x of board?.arrivals ?? []) {
    hosts.push({ p: x.p, q: x.q, tile: x.tile, unit: x.unit });
    // The origin roster has let it go and the destination roster may not have loaded yet. The board already
    // draws this opened arrival; keep its ownership mark, with the same holding and generation check as a roster.
    if (holdings.some(h => hostOfHolding(x.id, h))) hostIds.push(String(x.id));
  }
  // (a conquest season: the host that took a keep is in the roster on the keep's tile, sealed, for the turn of the
  // capture — map/board.mjs characterPlace `inKeep` —, and the character stands by the keep with it. It sees from that
  // tile as it did through the hold: the land of the province went dull, out of sight, in the very second the
  // province was taken; the local test chain, 2026-10-11)
  if (board?.place?.inKeep) {
    const row = (board.hosts ?? []).find(h => h.id === board.place.host);
    hosts.push({ p: board.place.p, q: board.place.q, tile: board.place.tile, unit: row?.unit ?? board.place.unit ?? 0 });
  }
  const routes = board?.routes ?? [];
  const dedupe = list => [...new Map(list.map(o => [`${o.p},${o.q},${o.tile},${o.unit ?? ''}`, o])).values()];
  return { mode, ringsOpen, ...sparse, ready, scope, wallet: fs.wallet?.address ?? null, stage, faction: int(fs.citizen?.faction) ? fs.citizen.faction : null,
    villages, hosts: dedupe(hosts), candidates, explored: dedupe(explored), destinations: dedupe(destinations), hostIds: [...new Set(hostIds)].sort(),
    home: a && int(a.tile) ? { p: a.p, q: a.q, tile: a.tile, state: a.state ?? null, tier: a.tier ?? 0 } : null,
    routes: dedupe(routes), board, genesisTs: fs.clock?.genesisTs ?? null, chainNow: () => fs.chain?.now?.() ?? 0,
    ...(small ? { extraAnchors: ownTileSight(fs.ownLand?.player?.ownTiles, small.ownTileSight) } : {}) };
}
/** (small-start) The viewer's own tiles ("p,q,tile", the land summary's JSON) as survey anchors that see `radius` round them. */
export function ownTileSight(keys, radius) {
  const out = [];
  if (!Array.isArray(keys) || !int(radius)) return out;
  for (const k of keys) {
    const m = /^(-?\d+),(-?\d+),(\d+)$/.exec(String(k));
    const h = m ? tileHex(Number(m[1]), Number(m[2]), Number(m[3])) : null;
    if (h) out.push({ q: h.q, r: h.r, radius, level: L3, kind: 'own-tile' });
  }
  return out;
}
