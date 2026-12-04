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
//   - a seal is a seal until a record opens it. A march that has arrived is still sealed: its owner opens it in the
//     turn it arrives in, or — the turn over and its key out — anyone does, the keepers at once (the pipeline,
//     clock.mjs). So a seal whose turn has come stays where it left — `due` — until its REVEAL record is read, and
//     the viewer's own march that has arrived stands sealed on its destination (`await`) until the board says it is
//     open; opened, it waits for the turn's clashes to be decided (`pending`). The rules decide them after the turn
//     has ended, its seals have been taken for the season's reveal window and the draw has come: with a window of
//     one turn, a minute into the turn after next. Nothing here says that anyone is fighting: a fight is told when
//     its record comes (the page's own battle, fx/battle.mjs);
//   - another nation's host whose seal has been opened has arrived on the tile its public REVEAL record names: where
//     the viewer sees that tile it lies there, opened (`landed`), until the map itself shows the host — the Province
//     holds it once its arrival turn is decided — or that draw is past. It carries where it arrived, how many set
//     out and the turn it arrived in: not where it came from, and nothing of what it will do;
//   - what the viewer does not see is not in the cast: another village's work, another's host, a seal and a host
//     that has arrived show only in sight (survey level 3) — and what is asked of the survey is a TILE: a thing of
//     another's at a place that is no tile of a Province, or of which the survey gives no number, is not in the cast
//     (asked of a place without a tile, the map's survey answers for the best-seen tile of the whole Province) —
//     nor is any of them where no survey is handed in at all: what is not known to be seen is not shown.
//     Not asked here, because they are not this module's to cut: caravans and borders (public records: living/
//     facts.mjs chooses which carts are walked), traces (the memory's, below), and what stands at the viewer's own
//     gates (`threats`: the facts make it of hosts the viewer sees);
//   - a tile on which a fight was decided is marked for some turns after (`trace`, the far views' alone). Whose it
//     is to see is the memory's to say (living/traces.mjs) — a tile in sight when the page first held that clash's
//     record, a village of the viewer's own then, or one a host of the viewer's own fought on — and is not asked
//     again here: such a mark may lie on a tile the viewer no longer sees, and none comes to a tile that came into
//     sight afterwards. It carries the tile and the turn, and nothing of who fought.
import { cartAt, turnMarks } from './carts.mjs';

const clamp01 = x => Math.max(0, Math.min(1, x));
const key = p => `${p.p},${p.q},${p.site ?? `t${p.tile}`}`;
/** The number a record gives of a place, or NaN where it gives none: `Number(null)` is 0, and a place that is not said is not Province 0. */
const said = v => (v === null || v === '' || typeof v === 'boolean' ? NaN : Number(v));
/** A whole number a record gives, for an actor of another's to carry — or `otherwise`: never the thing the record held in its place. */
const wholeOr = (v, otherwise) => { const n = said(typeof v === 'object' ? null : v); return Number.isInteger(n) ? n : otherwise; };
/** The nations (the six factions: 0 to 5). */
const NATIONS = 6;
/** The nation a record names, for an actor of another's to carry: one of the six, or null. */
const nationOr = v => { const n = wholeOr(v, null); return n !== null && n >= 0 && n < NATIONS ? n : null; };

/** The survey level from which another player's living things show (map/survey.mjs L3: in sight). */
export const SIGHT = 3;
/** The tiles of a Province (fgeo.mjs PROVINCE_TILES: the cast's test holds the two together). */
export const TILES = 61;
/** A tile of a Province: a whole number from 0 to 60. Anything else is no tile — and nothing of another's is shown at no tile. */
const isTile = t => Number.isInteger(t) && t >= 0 && t < TILES;
/** A place another's thing can be shown at: a Province (two whole numbers) and a tile of it. */
const isPlace = (p, q, tile) => Number.isInteger(p) && Number.isInteger(q) && isTile(tile);
/**
 * Whether the viewer sees a place, by what the survey says of it: its level there is a number, at "in sight" or
 * above. An answer that is no number — none at all, a word, a thing — is "not seen"; and with no survey to ask
 * (`level` is no function) nothing is seen.
 */
const seesWith = level => (typeof level === 'function' ? (p, q, tile) => { const l = level(p, q, tile); return typeof l === 'number' && l >= SIGHT; } : () => false);
/**
 * How a scaffold stands: 0 a staked plot (an item that waits its turn), then the three stages of a building being
 * built by the share of its time gone — its first course, its walls, its roof's timbers. A building being built is
 * never at 0 (people/crowds.mjs BUILDING_FROM: the same rule for the picture).
 */
export const BUILD_STAGES = 4;
export const buildStage = share => Math.min(BUILD_STAGES - 1, 1 + Math.floor(clamp01(share) * (BUILD_STAGES - 1)));

/**
 * The fields an actor of another nation's departure has: all of them, and no other (a test holds this list).
 * `due`: its arrival turn has come and no record has opened it yet (it has arrived somewhere, sealed).
 */
export const SEAL_FIELDS = Object.freeze(['id', 'kind', 'own', 'faction', 'place', 'troops', 'arriveBell', 'due', 'evidence']);
/**
 * A seal whose arrival turn has ended unopened is kept for this share of the next turn: the keepers open what its
 * owner did not as soon as the turn's key is out, a few seconds into the next (clock.mjs: the reveal window opens
 * then), and the page reads that with its next poll. One still unopened after that is taken off the board unsaid:
 * nothing is known of it (the window itself stays open longer — a turn, by the season's figure —, and a seal
 * opened late in it is told only if it is read in the first half of that turn: living/index.mjs).
 */
export const SEAL_GRACE = 0.25;
/** The stages of a turn's pipeline in which its clashes are not yet resolved (clock.mjs PIPELINE, all but the last). */
export const UNRESOLVED = Object.freeze(['open', 'awaitingBeacon', 'revealing', 'awaitingSeed', 'resolving']);
/**
 * The fields an actor of another nation's host has that has arrived, its seal opened, its arrival turn not yet
 * decided: all of them, and no other (a test holds this list). `place` is the tile it arrived on, as its public
 * REVEAL record names it; nothing says where it came from or what it will do.
 */
export const LANDED_FIELDS = Object.freeze(['id', 'kind', 'own', 'faction', 'place', 'troops', 'arriveBell', 'earliest', 'share', 'evidence']);
/**
 * The fields an actor of a host that stands on the board has: all of them, and no other (a test holds this list).
 * It carries the tile the host stands on, whose it is and how strong — what the map's own flag of that host says near
 * —, and nothing of where it came from or where it may go. `ready`, `home`: of the viewer's own only. `order`: its
 * place among the hosts of its Province that are in the cast's facts, in the roster's order (living/facts.mjs) —
 * a number made of the listed hosts alone.
 */
export const HOST_FIELDS = Object.freeze(['id', 'kind', 'own', 'faction', 'place', 'unit', 'troops', 'stamina', 'ready', 'home', 'garrison', 'forming', 'order', 'evidence']);
/**
 * The fields an actor of a nation's border has: all of them, and no other (a test holds this list). `faction`: the
 * nation whose land it is the rim of; `theirs`, `ours`: what that nation has declared of the viewer's, and the
 * viewer's of it (0 war, 1 passage, 2 alliance); `land`: the Provinces that nation holds (`"p,q"`).
 */
export const BORDER_FIELDS = Object.freeze(['id', 'kind', 'own', 'faction', 'theirs', 'ours', 'land', 'evidence']);
/**
 * The fields an actor of a battle's trace has: all of them, and no other (a test holds this list). `place`: the tile
 * a fight was decided on; `bell`: the turn of that clash; `age`: turns since the turn it was decided in (0 in that
 * turn); `own`: a host of the viewer's own fought there, or it was the viewer's own village. It carries no nation
 * and no host: nothing is drawn of who fought.
 */
export const TRACE_FIELDS = Object.freeze(['id', 'kind', 'own', 'faction', 'place', 'bell', 'age', 'evidence']);

/**
 * The cast for `facts` (living/facts.mjs `readFacts`; every part optional):
 *   now          chain seconds
 *   bell         the turn now; turnShare: how far the turn has run (0..1)
 *   sight(p, q, tile) → the viewer's survey level there, a number (an answer that is none is "not seen"). Where NO
 *                `sight` is handed in, nothing is in sight: of others, only what is not asked of the survey is in
 *                the cast then (caravans, borders, traces). living/facts.mjs hands the page's in, always
 *   builds       [{own, p, q, site, tile, slot, item, queued, share, doneAt, bell?, faction?}]
 *   reserve      {p, q, site, tile, faction, units: [{unit, n}]} — the viewer's own village's troops not in a host
 *   workshop     {p, q, site, tile, faction, copies, bps, state, lacking, perHour, dormant, dryBell, dryInput, t0} — the
 *                viewer's own village's workshops at this second (living/workshop.mjs workshopAt), or nothing
 *   hosts        [{id, p, q, tile, unit, troops, faction, forming, fromBell}] — the viewer's own
 *   marches      [{host, unit, troops, lead, hexes, departBell, arriveBell, share, arrived, faction, dest?, open?, stage?}]
 *                — the viewer's own, known to this browser (`unit`, `troops`: null where the page's roster no longer
 *                holds the host; `lead`: the host the viewer's own character leads; `dest` `{p, q, tile}`, `open` and
 *                `stage` of one that has arrived: its destination, whether the board says its seal is open, and the
 *                stage of its arrival turn's pipeline — clock.mjs PIPELINE; `decideBell`, `waitShare` of the same:
 *                the earliest turn its clashes can be decided in, and how much of the wait until then is over)
 *   departures   [{host, p, q, tile, faction, troops, arriveBell}] — public DEPART records of others, on the road
 *   due          [{host, p, q, tile, faction, troops, arriveBell, opened, decideBell?, waitShare?, standing?, over?}] —
 *                the same records of marches whose arrival turn is this one or one of the two before; `opened`: the
 *                REVEAL record of that host (`{p, q, tile, bell}`: where it arrived), or nothing; of one that is
 *                opened: the earliest turn its arrival turn's clashes can be decided in and how much of the wait
 *                until then is over, whether the map itself shows the host now, and whether that draw is past
 *   carts        [{key, ownerTag, seq, own, faction, cargo, hexes, secs, depart, arriveTs, arriveBell, to}] — caravans on the road
 *                (public), each with its walk (living/carts.mjs); genesisTs: the chain second turn 0 began
 *   threats      [{p, q, site, tile, by: [{faction, troops, x, y}], stances}] — hosts of a nation at war that the
 *                viewer sees standing at the gates of the viewer's own village (living/facts.mjs)
 *   standing     [{id, p, q, tile, faction, unit, troops, stamina, own, ready, home, garrison, forming, order, arrived?}]
 *                — the hosts that stand on the board, one entry a host of a roster (`arrived`: the viewer's own, in no
 *                roster yet, its seal open): the viewer's own, and every other on a tile the viewer sees
 *                (living/facts.mjs; the cast asks `sight` of each again)
 *   borders      [{nation, theirs, ours, land: ["p,q", …]}] — every other nation that holds land, with what it has
 *                declared of the viewer's nation and the viewer's of it (living/borders.mjs bordersOf): public records
 *   traces       [{p, q, tile, bell, age, own}] — the tiles a fight was decided on these last turns, one a tile, as
 *                the page's memory of them tells it (living/traces.mjs): whose each is to see was judged when the
 *                page first held the clash's record
 * Returns the actors, own first, in a stable order. (No actor is made of a count of hosts in a province: such a count
 * takes in hosts the viewer does not see — living/facts.mjs.)
 */
export function castOf(facts = {}) {
  const now = Number(facts.now ?? 0), bell = Number(facts.bell ?? 0), sees = seesWith(facts.sight);
  const out = [], ids = new Set();
  // (one actor a record: a record the facts carry twice is one actor — the first)
  const add = a => { if (!ids.has(a.id)) { ids.add(a.id); out.push(a); } };
  for (const b of facts.builds ?? []) {
    if (!(Number(b.doneAt) > now)) continue;                                  // done: the building is the village's now
    if (!b.own && !(isPlace(b.p, b.q, b.tile) && sees(b.p, b.q, b.tile))) continue; // another's work: out of sight, or on no tile that could be asked of
    const share = b.queued ? 0 : clamp01(b.share ?? 0);
    add({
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
    add({ id: `reserve:${key(r)}`, kind: 'reserve', own: true, faction: r.faction ?? null, place: { p: r.p, q: r.q, site: r.site, tile: r.tile ?? null }, units, total: units.reduce((a, u) => a + u.n, 0), evidence: { record: 'Holding.reserve' } });
  }
  // the viewer's own workshops (S1): one actor for the village's forge, with how fast it runs and what holds it back
  const w = facts.workshop;
  if (w && w.copies > 0 && ['full', 'short', 'cold'].includes(w.state)) {
    add({ id: `workshop:${key(w)}`, kind: 'workshop', own: true, faction: w.faction ?? null, place: { p: w.p, q: w.q, site: w.site, tile: w.tile ?? null },
      copies: w.copies, bps: w.bps, state: w.state, lacking: [...(w.lacking ?? [])], perHour: w.perHour, dormant: !!w.dormant,
      dryBell: w.dryBell ?? null, dryInput: w.dryInput ?? null,
      evidence: { record: 'Holding.production+stores', settledAt: w.t0 ?? null, arms: w.perHour } });
  }
  for (const h of facts.hosts ?? []) {
    if (!h.forming) continue;                                                 // formed: the map's own token stands there
    add({ id: `forming:${h.id}`, kind: 'forming', own: true, faction: h.faction ?? null, place: { p: h.p, q: h.q, tile: h.tile }, unit: h.unit, troops: h.troops,
      fromBell: h.fromBell, turnsLeft: Math.max(0, Number(h.fromBell) - bell), share: Number(h.fromBell) - bell <= 1 ? clamp01(facts.turnShare ?? 0) : 0,
      evidence: { record: 'Province.entries', host: String(h.id), state: 'forming', fromBell: h.fromBell } });
  }
  for (const m of facts.marches ?? []) {
    const who = { own: true, faction: m.faction ?? null, unit: Number.isInteger(m.unit) ? m.unit : null, troops: Number(m.troops) > 0 ? Number(m.troops) : null, lead: !!m.lead };
    if (!m.arrived) {
      if (m.hexes?.length > 1) add({ id: `march:${m.host}`, kind: 'march', ...who, hexes: m.hexes.map(h => ({ q: h.q, r: h.r })), share: clamp01(m.share ?? 0), departBell: m.departBell, arriveBell: m.arriveBell,
        evidence: { record: 'marchbook+Holding.transit', host: String(m.host), arriveBell: m.arriveBell } });
      continue;
    }
    // arrived. A record that does not say where (an older book entry, a march this browser did not seal) is no actor
    const d = m.dest;
    if (!d || ![d.p, d.q, d.tile].every(Number.isInteger)) continue;
    const place = { p: d.p, q: d.q, tile: d.tile };
    // sealed on its destination until the board says its seal is open (its ArrivalSlot is there)
    // (`hexes`: its own road, which this browser holds — what was said over its column is said at the road's end)
    if (!m.open) add({ id: `await:${m.host}`, kind: 'await', ...who, place, hexes: (m.hexes ?? []).map(h => ({ q: h.q, r: h.r })), arriveBell: m.arriveBell, evidence: { record: 'marchbook', host: String(m.host), arriveBell: m.arriveBell, open: false } });
    // open: its turn's clashes are decided after the turn has ended, the seals of that turn have been taken for the
    // season's reveal window, and the draw has come (clock.mjs pipeline). Until the pipeline says so it waits.
    // `earliest`: the first turn in which that can be (living/facts.mjs `decideBell` — a bound, by the season's own
    // figures); `share`: how much of the wait until then is over (where the facts do not say: the turn it arrived in)
    else if (UNRESOLVED.includes(m.stage)) add({ id: `pending:${m.host}`, kind: 'pending', ...who, place, arriveBell: m.arriveBell, stage: m.stage,
      earliest: Number.isInteger(m.decideBell) ? m.decideBell : null,
      share: Number.isFinite(m.waitShare) ? clamp01(m.waitShare) : Number(m.arriveBell) >= bell ? clamp01(facts.turnShare ?? 0) : 1,
      evidence: { record: 'ArrivalSlot+pipeline', host: String(m.host), arriveBell: m.arriveBell, stage: m.stage, ...(Number.isInteger(m.decideBell) ? { earliest: m.decideBell } : {}) } });
  }
  // the hosts that stand on the board: for the far views (living/afar.mjs) — near, the map's own tokens and flags are
  // their figures. The viewer's own, wherever it stands; another's only where the viewer sees its tile; and no host
  // that has an actor of its own above — on the road, arrived and waiting, or forming: a roster the page read a
  // moment ago may still show such a host standing where it left (map/board.mjs ownHostRows says why)
  // (a tile is one of a Province's TILES: a number that is none is no place — a point made of it is the Province's
  // middle, map/opening.mjs placePoint, and the survey is then asked of the Province and not of a tile)
  const told = new Set(out.filter(a => a.kind === 'march' || a.kind === 'await' || a.kind === 'pending' || a.kind === 'forming').map(a => a.id.slice(a.id.indexOf(':') + 1)));
  for (const h of facts.standing ?? []) {
    if (!isPlace(h.p, h.q, h.tile) || told.has(String(h.id))) continue;
    if (!h.own && !sees(h.p, h.q, h.tile)) continue;                          // another's host — of any nation, the viewer's own too —, out of sight
    add({ id: `host:${h.id}`, kind: 'host', own: !!h.own, faction: nationOr(h.faction), place: { p: h.p, q: h.q, tile: h.tile },
      unit: Number.isInteger(h.unit) ? h.unit : null, troops: Number(h.troops) > 0 ? Number(h.troops) : 0, stamina: Number.isFinite(h.stamina) ? h.stamina : null,
      ready: !!h.own && !!h.ready, home: !!h.own && !!h.home, garrison: !!h.garrison, forming: !h.own && !!h.forming, order: Number.isInteger(h.order) && h.order >= 0 ? h.order : 0,
      // (the viewer's own that has arrived and is in no roster yet is there by its open seal: map/board.mjs `arrivals`)
      evidence: { record: h.own && h.arrived ? 'ArrivalSlot' : 'Province.entries', host: String(h.id) } });
  }
  // (`order` is counted again among the hosts that ARE actors, Province by Province: whatever numbers the facts
  // carry, a host that is no actor — one out of sight — leaves no gap in the order of those that are)
  const ranked = new Map();
  for (const a of out) { if (a.kind !== 'host') continue; const k = `${a.place.p},${a.place.q}`; if (!ranked.has(k)) ranked.set(k, []); ranked.get(k).push(a); }
  for (const list of ranked.values()) list.sort((a, b) => a.order - b.order || byName(a, b)).forEach((a, i) => { a.order = i; });
  const mine = new Set((facts.hosts ?? []).map(h => String(h.id)).concat((facts.marches ?? []).map(m => String(m.host))));
  // (what a seal carries of its record is plain — one of the six nations or none, a size that is a whole number or
  // 0, the turn —, whatever the record held in those places; and the place it left is a tile the viewer sees, or the
  // seal is not there)
  const seal = (d, due) => ({ id: `seal:${d.host}`, kind: 'seal', own: false, faction: nationOr(d.faction), place: { p: d.p, q: d.q, tile: d.tile }, troops: Math.max(0, wholeOr(d.troops, 0)), arriveBell: wholeOr(d.arriveBell, null), due,
    evidence: { record: 'DEPART', host: String(d.host), arriveBell: wholeOr(d.arriveBell, null) } });
  for (const d of facts.departures ?? []) {
    if (mine.has(String(d.host))) continue;                                   // the viewer's own march is the actor above
    if (!(wholeOr(d.arriveBell, -Infinity) > bell)) continue;                 // its arrival turn has come: `due` below says what is known of it then (a record that names no turn is no march on the road)
    if (!isPlace(d.p, d.q, d.tile) || !sees(d.p, d.q, d.tile)) continue;
    add(seal(d, false));
  }
  // a seal whose arrival turn has come: where it left, until a record opens it (or, the turn after, for SEAL_GRACE of
  // that turn: the round that ended its turn opens it then). Opened, it is no actor: its opening is told once (`newOpenings`)
  // (one seal a host: a host that has a seal already — on the road above, or from this list — keeps that one, `add`)
  for (const d of facts.due ?? []) {
    const arrive = Number(d.arriveBell);
    if (mine.has(String(d.host)) || d.opened) continue;
    if (!(arrive === bell || (arrive === bell - 1 && (facts.turnShare ?? 0) < SEAL_GRACE))) continue;
    if (!isPlace(d.p, d.q, d.tile) || !sees(d.p, d.q, d.tile)) continue;
    add(seal(d, true));
  }
  // another nation's host whose seal has been opened: it has arrived on the tile its REVEAL record names, and the
  // clashes of its arrival turn are not yet decided — for a turn and more the Province does not hold it, so the map
  // draws no host there, and where the opening's spark went nothing stood (seen on the sample world, 2026-11-21:
  // the viewer's own host marched onto a tile that looked empty). It lies there, opened, until the map itself
  // shows the host (`standing`) or its turn's draw is past (`over`) — and only where the viewer sees that tile.
  // `earliest`, `share`: as the viewer's own host that waits (living/facts.mjs)
  for (const d of facts.due ?? []) {
    const o = d.opened;
    if (!o || d.standing || d.over || mine.has(String(d.host))) continue;
    if (!isPlace(o.p, o.q, o.tile) || !sees(o.p, o.q, o.tile)) continue;
    add({ id: `landed:${d.host}`, kind: 'landed', own: false, faction: nationOr(d.faction), place: { p: o.p, q: o.q, tile: o.tile }, troops: Math.max(0, wholeOr(d.troops, 0)), arriveBell: wholeOr(d.arriveBell, null),
      earliest: Number.isInteger(d.decideBell) ? d.decideBell : null, share: Number.isFinite(d.waitShare) ? clamp01(d.waitShare) : null,
      evidence: { record: 'REVEAL', host: String(d.host), arriveBell: wholeOr(d.arriveBell, null) } });
  }
  // the nations' borders by their stances: one actor for every other nation that holds land — what it has declared
  // of the viewer's nation, what the viewer's has of it, and the Provinces it holds. Public records, whole: no
  // sight is asked (living/borders.mjs; the far views draw them: living/afar.mjs)
  for (const b of facts.borders ?? []) {
    if (!Number.isInteger(b?.nation) || ![0, 1, 2].includes(b.theirs) || ![0, 1, 2].includes(b.ours) || !(b.land?.length > 0)) continue;
    add({ id: `border:${b.nation}`, kind: 'border', own: false, faction: b.nation, theirs: b.theirs, ours: b.ours, land: b.land.map(String),
      evidence: { record: 'control+nations.json', provinces: b.land.length } });
  }
  // where a fight was decided (living/traces.mjs): one actor a tile. Whose it is to see is the memory's to say — a
  // tile in sight when the page first held the clash's record, the viewer's own village, a tile a host of the
  // viewer's own fought on —: no sight is asked here, and a tile that has gone out of sight since keeps its trace
  // (the far views draw them: living/afar.mjs)
  for (const t of facts.traces ?? []) {
    if (!isPlace(t?.p, t?.q, t?.tile) || ![t.bell, t.age].every(Number.isInteger) || t.age < 0) continue;
    add({ id: `trace:${t.p},${t.q},${t.tile}`, kind: 'trace', own: !!t.own, faction: null, place: { p: t.p, q: t.q, tile: t.tile }, bell: t.bell, age: t.age,
      evidence: { record: 'ClashInputs', p: t.p, q: t.q, bell: t.bell } });
  }
  // caravans on the road (public): where each is on its own recorded walk at this moment (living/carts.mjs)
  for (const c of facts.carts ?? []) {
    // (a walk whose times are no numbers is no walk: no cart stands on it)
    if (!Array.isArray(c?.secs) || !c.secs.every(Number.isFinite) || !Number.isFinite(c.depart)) continue;
    const at = cartAt(c.secs, c.depart, now);
    if (at.done) continue;                                                    // arrived: its goods are in the stores, the cart is gone
    add({ id: `cart:${c.key}`, kind: 'cart', own: !!c.own, faction: c.faction ?? null, cargo: [...(c.cargo ?? [])], hexes: c.hexes.map(h => ({ q: h.q, r: h.r })), k: at.k, f: at.f,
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
    add({ id: `threat:${key(t)}`, kind: 'threat', own: true, faction: facts.viewerFaction ?? null, place: { p: t.p, q: t.q, site: t.site, tile: t.tile ?? null },
      factions, troops: t.by.reduce((a, b) => a + (Number(b.troops) || 0), 0), at: t.by.map(b => ({ x: b.x, y: b.y, faction: b.faction, troops: b.troops })),
      evidence: { record: t.stances ? 'Province.entries+nations.json' : 'Province.entries', hosts: t.by.length } });
  }
  return out.sort((a, b) => (a.own === b.own ? 0 : a.own ? -1 : 1) || byName(a, b));
}
/** Two actors of one cast by their names (no two have one name: `add` in `castOf`). */
const byName = (a, b) => (a.id < b.id ? -1 : 1);

/** The evidence of a cast, one line an actor: what a test (or a person) reads to see that nothing is made up. */
export const evidenceOf = cast => cast.map(a => ({ id: a.id, kind: a.kind, own: a.own, place: a.place ?? null, evidence: a.evidence }));

/**
 * The marches of the public record whose arrival turn is `bell` or one of the `back` turns before it, each with
 * what opened it: `[{host, p, q, tile, faction, troops, arriveBell, opened}]` — `p`, `q`, `tile` where it LEFT (a
 * DEPART record says no more of where: origin, size, the turn it arrives; a number the record does not give is NaN
 * here, never 0), `opened` the REVEAL record of that host
 * (`{p, q, tile, bell}`: the province and tile it arrived at) or null while it is sealed. `chronicle`: the page's
 * public log (`[{record: {name, …}} | {name, …}]`); `factionOf(host)`: the nation that holds the village the host is
 * of, or null (a host of a village nobody is known to hold is not told, as the page's own list of departures has
 * it). `back` 2: a turn's clashes are decided in the turn after next (clock.mjs pipeline), and a host that has
 * arrived is told until then (`castOf`: `landed`).
 */
export function dueSeals(chronicle, bell, { factionOf = () => null, back = 2 } = {}) {
  if (!Number.isInteger(bell)) return [];
  const reveals = new Map(), out = [], told = new Set(), near = arrive => Number.isInteger(arrive) && arrive <= bell && arrive >= bell - back;
  for (const x of chronicle ?? []) {
    const r = x?.record ?? x;
    if (r?.name !== 'REVEAL') continue;
    const arrive = Number(r.arrive), at = { p: said(r.p), q: said(r.q), tile: said(r.tile), bell: arrive };
    if (near(arrive) && [at.p, at.q, at.tile].every(Number.isInteger)) reveals.set(`${r.host_id}|${arrive}`, at);
  }
  for (const x of chronicle ?? []) {
    const r = x?.record ?? x;
    if (r?.name !== 'DEPART') continue;
    const arrive = Number(r.arrive_bell), host = String(r.host_id);
    if (!near(arrive) || told.has(host)) continue;
    const faction = factionOf(host);
    if (!Number.isInteger(faction) || faction < 0 || faction >= NATIONS) continue;
    told.add(host);
    // (a record that does not say where it left has no place: not Province 0, tile 0 — `castOf` puts no seal there)
    out.push({ host, p: said(r.origin_p), q: said(r.origin_q), tile: said(r.origin_tile), faction, troops: Math.max(0, wholeOr(r.dep_mass, 0)), arriveBell: arrive, opened: reveals.get(`${host}|${arrive}`) ?? null });
  }
  return out;
}

/**
 * Seals that have just been opened: `[{host, faction, troops, from: {p, q, tile}, to: {p, q, tile} | null, bell}]` of
 * the marches in `facts.due` whose REVEAL record has been read (`opened`) and that are not in `seen` — a Set this
 * function keeps and adds to: one entry a march it has found open, the host AND the turn it arrived in. An opening
 * is news once a MARCH: a host that marches again is sealed again, and the opening of that seal is news again.
 * (Until 2026-11-24 the entry was the host alone, and of a host that marched a second time while the page stayed
 * open nothing was told — living/index.mjs played no opening: the seal went, and the opened seal was on its tile at
 * once. The fifth check of the tests found it, 2026-11-23; on the sample world's page, whose neighbours march
 * again some thirty turns on, it was seen the next morning.) What is asked is whether the place the seal left is
 * in the viewer's sight (`facts.sight`) at the look in which its opening is first found: one that is not then is
 * not told — nor later, when that place has come into sight, and whatever was seen of the seal before —, and
 * the viewer's own (`facts.marches`, `facts.hosts`) is the board's to tell. `to` — the tile the host arrived on, as
 * its REVEAL record names it — is given only where the viewer sees that tile: of a host that arrived out of sight
 * nothing is said but that its seal is open.
 * The fields of an opening are these and no other (OPENING_FIELDS: a test holds the list).
 */
export const OPENING_FIELDS = Object.freeze(['host', 'faction', 'troops', 'from', 'to', 'bell', 'evidence']);
export function newOpenings(facts = {}, { seen = new Set() } = {}) {
  const sees = seesWith(facts.sight);
  const mine = new Set((facts.hosts ?? []).map(h => String(h.id)).concat((facts.marches ?? []).map(m => String(m.host))));
  const out = [];
  for (const d of facts.due ?? []) {
    const k = String(d.host), o = d.opened, once = `${k}|${Number(d.arriveBell)}`;
    if (!o || seen.has(once)) continue;
    seen.add(once);
    if (mine.has(k) || !isPlace(d.p, d.q, d.tile) || !sees(d.p, d.q, d.tile)) continue;
    const there = isPlace(o.p, o.q, o.tile) && sees(o.p, o.q, o.tile);
    out.push({ host: k, faction: nationOr(d.faction), troops: Math.max(0, wholeOr(d.troops, 0)), from: { p: d.p, q: d.q, tile: d.tile }, to: there ? { p: o.p, q: o.q, tile: o.tile } : null, bell: Number(d.arriveBell),
      evidence: { record: 'REVEAL', host: k, arriveBell: Number(d.arriveBell) } });
  }
  return out;
}

/**
 * TRAIN records that are news: `[{seq, p, q, site, unit, n}]` of those in `trains` (`[{seq, p, q, site, unit, n, at}]`,
 * `at` the chain second the order was taken) that are no older than `fresh` chain seconds and not in `seen` (a Set of
 * seqs, which is added to). A training is over at once by the rules (the troops are in the reserve as the order is
 * taken): this is the one moment it has, played once and never again for the same record.
 * (No sight is asked here: a TRAIN record names a village and no tile. Whose trainings are in `trains` is the
 * caller's to choose, and where one is played it is cut by its village's own tile: living/facts.mjs, living/index.mjs.)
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
