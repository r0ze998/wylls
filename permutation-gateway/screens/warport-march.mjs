// WHAT A MARCH COMES TO, before it is sent: the turn it arrives on, whether the world would turn it back, who stands there
// and how many would be left — the page's march card, for a seat that has no page. Both seats ask here: the one at the
// Match Port (warport-orders.mjs) and the one a ruler takes in an open tab (demo/src/seatfacts.mjs).
//
// The caller hands over the rules kernel and the ring seeds, so this file runs in a page as well as in node. Nothing is
// written and nothing is ordered. PURE of files, clock and network.
import { pactOf, peaceBits } from './demopact.mjs';
import * as R from './rules.mjs';
import { DEPART_STAMINA, setDepartStamina } from '../../permutation-server/web/frontier/fmarch.mjs';
import { tileHex } from '../../permutation-server/web/frontier/fgeo.mjs';
import { forecast } from '../../permutation-server/web/frontier/hud/forecast.mjs';

/**
 * `{live, K, rings, genesis, seat, ways, sent}` (`K`: the rules kernel; `rings`: `[{ring, seed}]`; `genesis`: when bell 0
 * began, chain seconds; `ways`: createPaths' reading; `sent`: where the seat's armies on their way were sent, host →
 * `{p, q, tile, arrive}`). An army leaves on bell `turn` at `at` (chain seconds): now, unless the caller says when.
 */
export function createMarch({ live, K, rings, genesis, seat, ways, sent = new Map() }) {
  /** The turn one march from `a` to `b` arrives on, or null when no march reaches it (the world's own planner and lead). */
  function arrival(a, b, unit, s, { turn = s.turn, at = live.now() } = {}) {
    const plan = K.call('plan_path', { start: tileHex(a.p, a.q, a.tile), dest: tileHex(b.p, b.q, b.tile), unit, blocked: [], seeds: rings });
    if (!plan.ok || !plan.value || !plan.value.dirs.length || plan.value.dirs.length > R.MAX_PATH_STEPS) return null;
    const early = K.call('earliest_arrival_bell', { genesis_ts: genesis, depart_ts: Math.floor(at), secs: R.travelSecs(seat, plan.value.secs) }).value;
    return Math.max(turn + R.MIN_ARRIVAL_LEAD_BELLS, early);
  }
  /**
   * Why the world would turn an army that arrives at `dest` on bell `arrive` back unfought, with half its troops gone, or
   * null. It says so only when the army is there; the page refuses these before it sends (fmarch.mjs checkMarch
   * `arrivalTaken`, owner Q-LP70-1 (a)). One army of the seat's may arrive in a province on a turn, and a village under
   * its shield (or one that marches from under its own) takes no army of another nation: in the War, all of them.
   */
  function barred(dest, arrive, s) {
    if (s.me.marches.some(m => { const to = sent.get(m.host); return to && to.arrive === m.arriveBell && to.arrive === arrive && to.p === dest.p && to.q === dest.q; })) return 'ArrivalTaken';
    const pv = live.province(dest.p, dest.q), m = pv?.siteMirror[pv.sites.indexOf(dest.tile)];
    return m?.state === 1 && m.faction !== seat && Math.max(m.shieldUntilBell, s.me.shieldUntilBell) > arrive ? 'Shielded' : null;
  }
  /** The pact the seat will be in with nation `n` when the army arrives (they do not fight; a partner's castle stays its holder's: pactworld.mjs `held`), or null. */
  const partner = (n, arrive, s) => (n === seat || !Number.isInteger(n) ? null : pactOf(s.goal.pact, seat, n, arrive));
  /** Who would stand against the army, and how many of it would be left, as the page's march card says before the march is sent. */
  function fight(h, goal, arrive, s, { turn = s.turn } = {}) {
    const place = goal.dest, inSight = ways.sees(place, s), pv = live.province(place.p, place.q), camp = goal.camp ?? 0;
    // (a castle out of sight: its holder's troops only, an estimate, as on the page; with no nation holding it, nothing is known)
    const guess = !inSight && goal.holder >= 0 && goal.holder < 6, others = ways.standing(place, s, goal.holder ?? null).filter(x => x.nation !== seat);
    const foes = camp + others.filter(x => !partner(x.nation, arrive, s)).reduce((n, x) => n + x.troops, 0), friends = others.filter(x => partner(x.nation, arrive, s)).map(x => x.nation);
    const told = { foes: inSight || guess || goal.camp !== undefined ? foes : null, ...(guess ? { estimate: true } : {}), ...(friends.length ? { partners: friends } : {}) };
    if (!foes || !pv || !(inSight || guess)) return told;
    // (out of sight the page counts a castle's holder only; who is at peace is told for the turn of the arrival)
    const known = { ...pv, relations: peaceBits(s.goal.pact, arrive), ...(inSight ? {} : { entries: pv.entries.filter(e => e.tile !== place.tile || e.faction === goal.holder || e.faction === seat) }) }, was = DEPART_STAMINA;
    let f;
    setDepartStamina(s.goal.war.rules.departStamina);
    try { f = forecast(K, { host: { id: h.id, unit: h.unit, troops: h.troops, staminaValue: h.stamina, staminaBell: turn }, dest: place, departBell: turn, arriveBell: arrive, stance: 0, retreat: 'never' }, known, seat); } finally { setDepartStamina(was); }
    // (`stays`: how often it then stands there; else it is thrown back and what is left of it goes home)
    return { ...told, ...(f.ok ? { left: [f.troops.min, f.troops.max], stays: Math.round(((f.fates.Stays ?? 0) / f.runs) * 100) / 100 } : {}) };
  }
  return { arrival, barred, partner, fight };
}
