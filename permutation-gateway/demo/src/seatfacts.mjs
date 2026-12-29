// WHAT A HELD SEAT CAN KNOW BEFORE IT ORDERS, AND WHAT BECAME OF ITS ORDERS — for the ruler someone brought to the open tab
// (seatbridge.mjs → the local bridge's get_match_state). A person at this page sees, before a march is sent, when it
// arrives, who stands there and how many would be left; sees how near every nation is to each way of winning; sees which
// pact buttons can be pressed and why the others cannot; and gets a notice of every battle. The seat had the castles'
// places and a code. The words and numbers here are the Match Port's (screens/warport*.mjs), the same modules.
//
// The world's record is written for the person playing at this page. NOTHING THAT IS THEIRS ALONE IS COPIED: not their
// vote or guess, stores, road, pledges, what other nations think of them, nor a battle the seat had no army in. Nor does
// anything here tell which nation is theirs. What is told of a nation is told of all six in the same way.
//
// Nothing is written and nothing is ordered. A chunk of its own, loaded when a seat is claimed.
import * as PA from '../../screens/demopact.mjs';
import { threatsOf } from '../../screens/demopersona.mjs';
import * as R from '../../screens/rules.mjs';
import { createMarch } from '../../screens/warport-march.mjs';
import { createNews } from '../../screens/warport-news.mjs';
import { createPaths } from '../../screens/warport-paths.mjs';
import { hostId, hostParts } from '../../../permutation-server/web/frontier/faddr.mjs';

/**
 * How the world marches for a held seat, written out from screens/personaworld.mjs (PERSONA_WAR and `send`) and
 * liveworld.mjs (LIVE.NPC_AT): an army of base + perTurn × turn at most, raised when the turn's orders are carried out
 * (`stepAt` seconds into the turn). test/web-frontier-war-seatfacts.test.mjs holds these against the world's own.
 */
export const SEAT_MARCH = Object.freeze({ base: 100, perTurn: 3, min: 100, stepAt: 150 });
/** The armies raised for such marches are numbered from here in their village (personaworld.mjs `send`). */
const RAISED = 1_000;
/** The world's record of an army that left (its log's kind 30, DEPART). */
const DEPART = 30;
const NATIONS = [0, 1, 2, 3, 4, 5], isNation = n => NATIONS.includes(n), int = Number.isInteger;
const round = x => Math.round(x * 1000) / 1000;
/** What of the news is the seat's or everybody's. (A caravan taken from another nation is the business of the two it concerns.) */
const NEWS = new Set(['battle', 'army-arrived', 'marker-changed', 'council-session', 'caravan-delivered', 'caravan-taken']);
/** One piece of news as `seat` may read it, or null. (The loot of a camp and the stops of an expedition are the person's own.) */
export function tellable(x, seat) {
  if (!NEWS.has(x.kind) || (x.kind === 'caravan-taken' && x.a !== seat)) return null;
  const { loot: _loot, place, ...e } = x;
  return place === undefined || place === 'stop' ? e : { ...e, place };
}

/**
 * `{live, K, seat, marches}` (`live`: the page's world; `K`: the page's rules kernel; `marches`: what `took` answered
 * before the page was reloaded) → `{facts, refuse, took}`: `facts({pace})` what seatView adds to the seat's state;
 * `refuse(body)` why a march, or the yes to a joint attack, would come to nothing, before it is sent; `took(body)` an order
 * the world has queued → the army it sends (`{turn, dest, arrive, joint?}`) or null. Null while the match has not begun.
 */
export function createSeatFacts({ live, K, seat, marches: before = [] }) {
  const season = live.herald('/h/season')?.body, posted = live.goal()?.posted;
  if (!season || !int(posted) || !isNation(seat)) return null;
  const T = b => b - posted, sent = new Map(), gone = new Set(), asked = before.map(a => ({ ...a })), news = [];
  const ways = createPaths({ live, seat, posted }), reports = createNews({ live, seat, posted, ways });
  const { arrival, barred, partner, fight } = createMarch({ live, K, rings: season.rings.map(r => ({ ring: r.d, seed: r.seed })), genesis: season.genesisTs, seat, ways, sent });
  const read = { left: -1, refused: 0 };

  /** The world as the seat reads it: its own village in the place of the person's, no land of its own known. Null when it has no village. */
  function reading() {
    const s = live.summary(), v = s.neighbours?.find(x => x.nation === seat);
    if (!v || !s.goal) return null;
    departures(v.village);
    const mirror = live.province(v.village[0], v.village[1])?.siteMirror[v.village[2]];
    return { ...s, land: null, me: { ...v, shieldUntilBell: mirror?.shieldUntilBell ?? 0 } };
  }
  /**
   * The armies that left the seat's village since the last look, each with the order that sent it. An order is carried out
   * in the turn it was sent or the next (an online match's goes round by the room first: one more). An army that accepted
   * joint attack sends is numbered below RAISED (pactworld.mjs `jointMarch`), one of the seat's own marches above.
   */
  function departures([p, q, site]) {
    for (const x of live.records(read.left)) {
      read.left = Math.max(read.left, x.seq);
      const h = x.kind === DEPART ? hostParts(x.fields.host_id) : null, on = x.fields?.depart_bell;
      if (!h || h.p !== p || h.q !== q || h.site !== site) continue;
      gone.add(String(x.fields.host_id));
      const i = asked.findIndex(a => !!a.joint === h.seq <= RAISED && a.turn <= on && on <= a.turn + 2);
      if (i >= 0) sent.set(String(x.fields.host_id), { ...asked.splice(i, 1)[0].dest, arrive: x.fields.arrive_bell });
    }
  }
  const home = s => ({ p: s.me.village[0], q: s.me.village[1], tile: s.me.tile });

  /** When a march sent now, or on match turn `from`, leaves: the world carries a turn's orders out at one moment of it. */
  function leaves(s, from = null) {
    const late = s.into >= SEAT_MARCH.stepAt ? 1 : 0, turn = Math.max(s.turn + late, from !== null && posted + from > s.turn ? posted + from + 1 : 0);
    return { turn, at: season.genesisTs + turn * R.BELL_SECS + SEAT_MARCH.stepAt };
  }
  /** The army that would go: one raised before that never left, else a new one of as many troops as the turn allows. (The world forgets an army once it has left: one that was thrown back and came home marches no more.) */
  function army(s, turn) {
    const [p, q, site] = s.me.village, most = SEAT_MARCH.base + SEAT_MARCH.perTurn * Math.max(0, T(turn));
    const idle = s.me.hosts.find(h => h.state === R.ES.ROSTER && h.tile === s.me.tile && h.province[0] === p && h.province[1] === q && hostParts(h.id)?.seq > RAISED && !gone.has(String(h.id)));
    return idle && idle.troops >= most ? { id: idle.id, unit: idle.unit, troops: idle.troops, stamina: idle.stamina, idle: true }
      : { id: idle?.id ?? String(hostId({ p, q, site, gen: 0, seq: RAISED })), unit: idle?.unit ?? 0, troops: most, stamina: R.STAMINA_CAP, idle: !!idle };
  }
  /** Why the village can send no army at all now: its province or its roads are full. */
  function full(s, h) {
    if (s.me.marches.length >= R.TRANSIT_SLOTS) return 'Full';
    if (h.idle) return null;
    const pv = live.province(s.me.village[0], s.me.village[1]), here = pv.entries.filter(e => e.state === R.ES.ROSTER || e.state === R.ES.MUSTER_PENDING);
    return here.length >= R.PROVINCE_HOST_CAP || here.filter(e => e.faction === seat).length >= R.FACTION_RESIDENT_CAP || !pv.entries.some(e => e.state === R.ES.FREE) ? 'Full' : null;
  }
  const isPlace = d => int(d?.p) && int(d.q) && int(d.tile) && d.tile >= 0 && d.tile <= 60 && !!live.province(d.p, d.q);

  /** Another army of the seat's that arrives in the province on that turn: on its way already, or ordered and not yet gone. */
  const taken = (dest, arrive, s) => (asked.some(a => a.arrive === arrive && a.dest.p === dest.p && a.dest.q === dest.q) ? 'ArrivalTaken' : barred(dest, arrive, s));
  /** The castle the seat's own army goes to when it says yes to offer `id` (a joint attack sends it at once), or null. */
  function jointPlace(id, s) {
    const o = s.goal.pact?.offers?.find(x => x.id === id && x.to === seat && x.kind === 'joint'), c = o && s.goal.castles.find(x => x.nation === o.castle);
    return c ? { p: c.p, q: c.q, tile: c.tile } : null;
  }

  /** Why a march to `dest` would come to nothing, or null. The world says it to nobody: such a march uses up the seat's turn to march. */
  function refuse(order) {
    const s = reading();
    if (!s) return 'NoVillage';
    const go = leaves(s);
    if (order.do === 'accept') {
      const dest = jointPlace(order.offer, s), arrive = dest && arrival(home(s), dest, 0, s, go);
      return arrive && taken(dest, arrive, s) === 'ArrivalTaken' ? 'ArrivalTaken' : null;
    }
    if (!isPlace(order)) return 'BadData';
    const h = army(s, go.turn), arrive = arrival(home(s), order, h.unit, s, go);
    return arrive === null ? 'Path' : full(s, h) ?? taken(order, arrive, s);
  }
  function took(order) {
    const s = reading(), joint = order.do === 'accept', dest = joint ? s && jointPlace(order.offer, s) : { p: order.p, q: order.q, tile: order.tile };
    if (!dest) return null;
    const go = s && leaves(s), arrive = s && arrival(home(s), dest, joint ? 0 : army(s, go.turn).unit, s, go), a = { turn: live.turn(), dest, arrive, ...(joint ? { joint: true } : {}) };
    asked.push(a);
    return { ...a, dest: { ...dest } };
  }

  /** A read costs a battle forecast for each place: asked again with nothing changed, the last answer stands. */
  let last = { key: null, list: [] };
  function choices(s, pace) {
    const key = [s.turn, s.into >= SEAT_MARCH.stepAt, pace?.nextMarchTurn, s.records, live.pactLog?.()?.length, live.orders.length, asked.length].join();
    if (key !== last.key) last = { key, list: marches(s, pace) };
    return last.list;
  }
  /** The places a march is for: the castles and the expedition's marker. `{order, ok, reason?, …}` as the Match Port's `allowedOrders`. */
  function marches(s, pace) {
    const now = T(s.turn), wait = int(pace?.nextMarchTurn) && pace.nextMarchTurn > now ? pace.nextMarchTurn : null, go = leaves(s, wait), h = army(s, go.turn), none = full(s, h);
    const marker = s.goal.exploration?.marker;
    return [...s.goal.castles.map(c => ({ to: 'castle', nation: c.nation, holder: c.holder, dest: c })), ...(marker ? [{ to: 'marker', dest: marker }] : [])].map(goal => {
      const dest = { p: goal.dest.p, q: goal.dest.q, tile: goal.dest.tile }, arrive = arrival(home(s), dest, h.unit, s, go);
      const told = { order: { kind: 'march', ...dest }, to: goal.to, ...(goal.nation === undefined ? {} : { nation: goal.nation }) };
      if (arrive === null) return { ...told, ok: false, reason: 'Path' };
      const why = taken(dest, arrive, s) ?? none ?? (wait === null ? null : now < pace.marchFrom ? 'TooEarly' : 'Cooldown'), pact = goal.to === 'castle' ? partner(goal.holder, arrive, s) : null;
      return { ...told, ok: !why, ...(why ? { reason: why } : {}), departTurn: T(go.turn), arriveTurn: T(arrive), ...fight(h, goal, arrive, s, go), ...(pact ? { pact: pact.kind } : {}) };
    });
  }

  /** What each way of winning asks for and how far each nation is. */
  function progress(s) {
    const g = s.goal, w = ways.paths(s), x = w.exploration, d = g.diplomacy ? ways.council(s) : null;
    // (a held seat's research goes on by itself: the prices of the technologies stay out)
    const { techs, ...science } = w.science ?? {};
    return {
      race: threatsOf(g, s.turn).flatMap(t => t.paths.filter(y => y.frac > 0).map(y => ({ nation: t.nation, path: y.path, frac: round(y.frac), level: y.level ?? 'none' }))),
      ways: {
        territory: w.territory,
        ...(w.science ? { science: { ...science, known: [...g.science.known] } } : {}),
        ...(g.economy ? { economy: { share: NATIONS.map(n => g.economy.sites.find(y => y.nation === n)?.share ?? 0) } } : {}),
        ...(x ? { exploration: { marker: x.marker, holdTurns: x.holdTurns, ...(x.countsFrom ? { countsFrom: x.countsFrom } : {}), arriveBy: x.arriveBy, minTroops: x.minTroops, holder: x.holder, heldTurns: x.heldTurns, ...(x.standing ? { standing: x.standing } : {}) } } : {}),
        ...(d ? { diplomacy: { needVotes: d.needVotes, needInRow: d.needInRow, meetings: d.meetings, chosen: d.chosen, ...(d.last ? { last: d.last } : {}) } } : {}),
      },
    };
  }

  /** What can be proposed to each nation now and why the rest cannot, by the judges the world itself asks. */
  function diplomacy(s) {
    const g = s.goal, rec = g.pact, b = s.turn, st = PA.stateFromRecord(rec, { ended: !!g.result }), castles = g.castles.map(c => c.nation), allowed = [];
    const say = (op, to, why) => allowed.push({ op, to, ok: !why, ...(why ? { reason: why } : {}) });
    for (const n of NATIONS) {
      if (n === seat) continue;
      const o = PA.playerOptions(st, { me: seat, to: n, bell: b, castles }), p = PA.pactOf(st, seat, n, b);
      for (const op of ['ally', 'truce', 'joint', 'gift', 'betray']) say(op, n, o[op].ok ? null : o[op].code);
      // (asked of a copy: the judge of an extension writes the yes down)
      if (p?.kind === 'ally') { const r = PA.extend(PA.stateFromRecord(rec, { ended: !!g.result }), { id: p.id, by: seat, bell: b }); say('extend', n, r.ok ? null : r.code); }
    }
    const answerable = o => PA.offerWhy(st, { from: o.from, to: o.to, kind: o.kind, bell: b, accepting: true })?.code
      ?? (o.kind === 'joint' ? PA.jointWhy(st, { from: o.from, to: o.to, castle: o.castle, arrive: o.arrive, bell: Math.min(b, o.arrive - st.rules.jointMinLead) })?.code : null) ?? null;
    const w = g.war.rules, r = st.rules, voteAt = T(rec.exileVote?.at ?? posted + w.exileAt);
    return {
      allowed,
      offers: Object.fromEntries(rec.offers.filter(o => o.to === seat).map(o => { const why = answerable(o); return [o.id, { ok: !why, ...(why ? { reason: why } : {}) }]; })),
      rules: { alliancesFrom: w.allyFrom, lastBell: w.lastBell, allyTurns: r.allyBells, truceTurns: r.truceBells, offerTurns: r.offerLife, traitorTurns: r.traitorBells, jointLead: r.jointMinLead, giftTroopsMax: r.giftTroopsMax, giftGoodsMax: r.giftGoodsMax, giftEvery: r.giftEvery },
      exileVote: { from: w.allyFrom, until: voteAt - 1, open: T(b) >= w.allyFrom && T(b) < voteAt && !g.result },
    };
  }

  /** The armies on their way, with the place each was sent to (known for the marches this page took). */
  const onTheWay = s => s.me.marches.map(m => { const to = sent.get(m.host); return { host: m.host, departTurn: T(m.departBell), arriveTurn: T(m.arriveBell), ...(to?.arrive === m.arriveBell ? { dest: { p: to.p, q: to.q, tile: to.tile } } : {}), ...(m.arriveBell <= s.turn ? { arrived: true } : {}) }; });

  /** What happened since the last look: the marches that never left, the orders refused when they were carried out, the battles. */
  function observe(s) {
    // (`departures` has taken away the orders that sent an army. A yes to a joint attack that sent none is told by the attack itself)
    while (asked.length && s.turn > asked[0].turn + 2) { const a = asked.shift(); if (!a.joint) news.push({ turn: T(a.turn), kind: 'march-failed', at: a.dest }); }
    const no = live.orderRefusals?.(seat) ?? [];
    for (const x of no.slice(read.refused)) news.push({ turn: x.turn, kind: 'order-refused', order: x.do, reason: x.code });
    read.refused = no.length;
    for (const x of reports.since(s)) {
      const e = tellable(x, seat);
      if (e) news.push(e);
    }
  }

  /** `pace`: live.seatPace(seat). → what seatView adds, or null when the seat has no village. */
  function facts({ pace = null } = {}) {
    const s = reading();
    if (!s) return null;
    observe(s);
    const tiles = NATIONS.map(() => 0);
    for (const pv of s.territory ?? []) for (const o of pv.owners ?? []) if (isNation(o)) tiles[o]++;
    const go = leaves(s);
    return { ...progress(s), marches: s.goal.result ? [] : choices(s, pace), diplomacy: diplomacy(s), onTheWay: onTheWay(s), news: [...news],
      you: { marchTroops: army(s, go.turn).troops }, castles: ways.castles(s).map(c => ({ ...(int(c.heldTurns) ? { heldTurns: c.heldTurns } : {}), standing: c.standing })), tiles };
  }
  return { facts, refuse, took };
}
