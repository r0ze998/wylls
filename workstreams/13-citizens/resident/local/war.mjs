// ⑬ resident: THE MARCH, the choice (launch-lane3, 2026-12-25). KEY-FREE and pure: no file, no socket, no clock.
//
// Off unless the runner is given a `war` port (runner.mjs `localStep({war})`; today only the devnet client's `--marches`,
// ../devnet/march.mjs): then an observation carries `obs.war` — what this resident sees of its own armies and of the
// castles its nation's page would show it — and the brain (brain.mjs localCandidates) adds two orders to its own:
//
//   defend   an army of mine to a castle of my nation that another nation is taking (its count runs)
//   march    an army of mine to a castle of another nation that it is strong enough to take
//
// Both are the page's ordinary sealed march (Depart). WHICH castle is the rule the owner approved for the operator's war
// residents (2026-11-19, permutation-gateway local-play-operator-war.mjs `chooseMarch`): defend first, the nearest; then
// the attack with the best strength, then the shortest way; an army is sent only with 100 or more, at least 1.5 times the
// castle's guard; an army that is taking a castle stays there. The order of that rule — defend, attack, form an army from
// 300, train, build — is kept here as scores, so a personality or the diplomatic memory can still weigh an attack:
//   defend  5      above every other order, whatever a personality and a grudge add to it (the most: a raider's training
//                  while a rival troubles it, 0.95 + 1.6 + 0.6)
//   march   1.3    above the plan's next building (1.1), under one a personality prefers (1.55); a raider's +0.6 and an
//                  expansionist's +0.3 are the weights their expeditions already have (personality.mjs)
//   muster  1.2    (2.5 for a defence) only while no army of mine has a castle to go to and one formed from the reserve
//                  would; otherwise the brain's own 0.12
// WHERE a march goes is never written into a candidate, the log or the journal: the order is sealed until it arrives, and
// a resident's log is not (the port tells the place in its own line after the arrival). The nation it goes against may
// be: the diplomatic memory weighs that (`meta.against`).
import { MUSTER_MIN, MAX_HOSTS } from '../../../../permutation-gateway/src/frontier/local-play-operator-war.mjs';

/** The one order of a march, as the resident's journal and the program name it. */
export const MARCH_ORDER = 'Depart';
export const WAR_SCORES = Object.freeze({ defend: 5, march: 1.3, muster: 1.2, musterThreatened: 2.5 });
/**
 * The resident's own limits on its marches, on top of the operator's (200 a day for everybody, 20 a player):
 *   perDay 4, at most 10   the client's `--max-marches-day`; six residents then use 24 of the operator's 200
 *   gapTurns 3             turns between two orders
 */
export const MARCH_LIMITS = Object.freeze({ perDay: 4, perDayMax: 10, gapTurns: 3 });
/**
 * In turn b the program lets an army leave or form in a province that is finished through turn b - 2 (frontier-abi
 * prologue.rs `resident_ok`, else NotResident). The keeper finishes a turn some minutes into the next one, so this holds
 * all along while it is on time; when it is late, it comes true some minutes into the turn. An order a resident wants most
 * is waited for that long into a turn before the turn is given to something else.
 */
export const SETTLE_WAIT_SECS = 360;
const TURN_SECS = 600;
/** Seconds into the turn by the observation's own clock, or null. */
const intoTurn = obs => (Number.isSafeInteger(obs?.nowSecs) && Number.isSafeInteger(obs?.genesisTs) && obs.nowSecs >= obs.genesisTs ? (obs.nowSecs - obs.genesisTs) % TURN_SECS : null);
const settlesSoon = obs => { const s = intoTurn(obs); return s !== null && s < SETTLE_WAIT_SECS; };

/**
 * Why no march may be ordered now, whichever it is → the reasons, [] for none. `war`: the port's look. An attack also
 * leaves the day's last march for a defence.
 */
export function marchHolds(war, bell) {
  const out = [], m = war?.march;
  if (!m) return ['no castle to march to'];
  if (war.unanswered > 0) out.push('whether my last march left is not known yet: no other until it is');
  if (Number.isInteger(war.nextBell) && bell < war.nextBell) out.push(`my last march was ordered a moment ago: the next from turn ${war.nextBell}`);
  if (!(war.left > 0)) out.push(`my ${war.perDay} marches of the day are used`);
  else if (m.kind !== 'defend' && war.left === 1 && war.perDay > 1) out.push('the last march of the day is kept for a defence');
  if (war.fullTransit) out.push('every march slot of my village is in use');
  return out;
}

/** The hold of a province the program lets no army leave yet; `lag` = the turns it is late (0: none). */
const settling = lag => (lag > 0 ? `the province my army stands in is ${lag} turn(s) late: no army leaves it yet` : null);

/**
 * The march's candidates, pushed onto `out` (the village's own are there already), and the village's Muster as an army
 * that marches needs it. `hold(key)`: the brain's failure memory (the doubling hold after a refusal). → `out`.
 */
export function warCandidates(obs, out, { bell, hold = () => null } = {}) {
  const w = obs?.war;
  if (!w?.on) return out;
  const m = w.march;
  if (m) {
    const held = marchHolds(w, bell);
    const fh = hold(MARCH_ORDER); if (fh) held.push(fh);
    const wait = settling(m.lag), soon = !held.length && m.lag === 1;
    if (wait) held.push(wait);
    const defend = m.kind === 'defend';
    out.push({ id: `${defend ? 'defend' : 'march'}:${m.host}`, kind: defend ? 'defend' : 'march',
      order: { name: MARCH_ORDER, v: { plan: m.id }, fields: { host: m.host, troops: m.troops, arrive_bell: m.arriveBell } },
      ...(defend ? {} : { meta: { against: m.holder } }), ...(held.length ? { held } : {}), ...(soon ? { soon: wait } : {}),
      score: defend ? WAR_SCORES.defend : WAR_SCORES.march,
      why: defend ? `my army of ${m.troops} to a castle of my nation under attack (${m.turns} turn(s) away)`
        : `my army of ${m.troops} to a castle guarded by ${m.guard} (${m.turns} turn(s) away; the castle is named once it arrives)` });
  }
  for (const c of out) {
    if (c.kind !== 'muster') continue;
    const held = [];
    if (w.hosts >= MAX_HOSTS) held.push(`${w.hosts} armies: enough`);
    if (w.reserve < MUSTER_MIN) held.push(`${w.reserve} spearmen at home: an army of mine starts at ${MUSTER_MIN}, enough to beat a castle's guard`);
    if (held.length) { c.held = [...(c.held ?? []), ...held]; continue; }
    if (!w.muster) continue;
    c.score = Math.max(c.score, w.muster === 'defend' ? WAR_SCORES.musterThreatened : WAR_SCORES.muster);
    c.why += w.muster === 'defend' ? ' — a castle of my nation is under attack and no army of mine can go' : ' — a castle is in its reach and no army of mine has one to go to';
    // (one hold, and the province is one turn late: it is that turn's end this order waits for, as a march's)
    if (c.held?.length === 1 && Number.isInteger(obs.province?.resolvedNext) && bell - 1 - obs.province.resolvedNext === 1) c.soon = c.held[0];
  }
  return out;
}

/**
 * The order this turn is kept for, or null: one that waits only for a province that is one turn late (`soon`) and is worth more
 * than every order that could be given now — so a building is not started in the first minute of every turn and the army
 * never leaves. Not past SETTLE_WAIT_SECS into the turn. → why.
 */
export function turnKeptFor(candidates, obs) {
  const soon = candidates.filter(c => c.soon).reduce((b, c) => (!b || c.score > b.score ? c : b), null);
  if (!soon || !settlesSoon(obs) || candidates.some(c => !c.held && c.score >= soon.score)) return null;
  return `this turn is kept for ${soon.kind === 'muster' ? 'forming an army' : 'my march'}: ${soon.soon}`;
}

/** Whether a sleeping resident wakes for a march it can order now, or minutes from now (the brain's idle back-off is for its own waits). */
export function wakesForMarch(obs, mem, bell) {
  const f = mem?.failures?.[MARCH_ORDER], w = obs?.war;
  return w?.on === true && !!w.march && (w.march.lag === 0 || (w.march.lag === 1 && settlesSoon(obs))) && marchHolds(w, bell).length === 0 && !(f && Number.isInteger(f.until) && f.until > bell);
}

/** For logs: what the resident sees of its war, without a place. */
export const warSeen = w => (!w ? null : !w.on ? { on: false, why: w.why ?? null }
  : { on: true, armies: w.hosts, ready: w.ready, castlesToTake: w.targets, underAttack: w.threatened, onTheWay: w.marching, marchesLeft: w.left, ...(w.why ? { why: w.why } : {}) });
