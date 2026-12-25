// (2026-12-26) The MARCHES of the local play bridge, as its player hears of them. PURE: no file, no socket, no clock, no
// key, no package.
//
// The march itself (which keep, the route, the sealed order, its one send, what became of it) is ⑬'s march port,
// workstreams/13-citizens/resident/devnet/march.mjs, over the page's own march flow; whether one may be ordered now is ⑬'s
// rule (resident/local/war.mjs). The port keeps to itself WHERE an army goes, because a resident's log is public. This
// bridge talks to the one player whose army it is, on that player's own machine: it says all the port tells it
// (`places()`: `{next: {id, to} | null, marches: [{host, kind, to, troops, turn, arriveBell, end}]}`; a port without it is
// fine: then the nation, the guard and the distance are said, and once the army has left, the place, from the port's memory
// in the player's own folder).
import { NATION_NAMES, UNITS } from './world-guide.mjs';

const nation = id => NATION_NAMES[id] ?? null;
const whole = n => (Number.isFinite(Number(n)) ? Math.floor(Number(n)) : null);
const turns = n => `${n} turn${n === 1 ? '' : 's'}`;
const spot = to => ({ p: to.p, q: to.q, tile: to.tile });
const idOf = m => `${m.kind === 'defend' ? 'defend' : 'march'}:${m.host}`;
/** ⑬'s and the page's texts say castle, the guide and everything else here keep. */
export const keepWords = text => (typeof text === 'string' ? text.replace(/castle/g, 'keep') : text);
/** A choice of `play_act` that sends an army. */
export const isMarch = choice => /^(march|defend):/.test(String(choice));

/** What the one march of a look (`war`) is aimed at, enough to know it again; null without one. `places`: the port's `places()`, or null. */
export function aimOf(war, places = null) {
  const m = war?.march;
  if (!m) return null;
  const to = places?.next?.id === m.id ? places.next.to : null;
  return { id: idOf(m), holder: m.holder, guard: m.guard, turns: m.turns, to: to ? spot(to) : null };
}
/** The same march as far as can be known: by the keep's place, or without one by all that was said of it (many keeps have one holder and one guard: how far it is counts too). */
export function sameAim(a, b) {
  if (!a || !b || a.id !== b.id || a.holder !== b.holder) return false;
  return a.to && b.to ? a.to.p === b.to.p && a.to.q === b.to.q && a.to.tile === b.to.tile : a.guard === b.guard && a.turns === b.turns;
}

/** The march of a look in the player's words: `{why, march}` for its line in `play_options`. */
export function tellMarch(war, places = null) {
  const m = war.march, { to } = aimOf(war, places), keep = to ? `the keep of province ${to.p},${to.q}` : 'a keep';
  const way = `${turns(m.turns)} away, arrives in turn ${m.arriveBell}`;
  return {
    why: m.kind === 'defend' ? `your army of ${whole(m.troops)} to ${keep} of your own nation, which another nation is taking (${way})`
      : `your army of ${whole(m.troops)} to ${keep} held by ${nation(m.holder)}, guarded by ${whole(m.guard)} (${way}); it has to stand there until the keep is taken`,
    march: { kind: m.kind, troops: whole(m.troops), heldBy: nation(m.holder), guard: whole(m.guard), turnsAway: m.turns, arriveTurn: m.arriveBell, ...(to ? { to } : {}) },
  };
}

/**
 * The muster of `play_options`: `rule`: the candidate with the war rule in it, `own`: without. One that only the war rule holds
 * back is the player's to ask for, with what the rule has against it.
 */
export function musterFor(rule, own) {
  if (!rule.held || !own || own.held) return rule;
  return { ...own, why: `${own.why ?? 'form an army'} (not suggested yet: ${rule.held.join('; ')})` };
}

/** The note of `play_options` on marches when none is among the options, else null. `war`: the look; null: this bridge was started without marches. */
export function marchNote(war) {
  if (war === null) return 'Marches: none, this bridge was started with --max-marches-day 0.';
  if (!war.on) return `Marches: none now (${war.why ?? 'not known'}).`;
  if (war.march) return null;
  const why = war.why ?? (war.hosts > 0 && war.ready === 0 ? 'no army of yours is ready to leave' : 'no keep in reach that your nation sees and an army of yours is strong enough for (1.5 times its guard)');
  return `Marches: open here, none to order now (${why}).`;
}
/** What to expect after a march that left, or that may have; nothing to add for one that did not. `taken`: the relay took it and named its transaction. */
export function marchNext(outcome, march, taken = false) {
  if (outcome === 'landed') return { next: `It is on its way${march.to ? ` to the keep of province ${march.to.p},${march.to.q}` : ''} and arrives in turn ${march.arriveTurn}; ${march.to ? 'nobody else sees where it goes' : 'where it goes stays sealed'} until then. play_status says how it ended.` };
  if (outcome === 'unknown' && taken) return { next: 'The operator\'s relay took it, and the chain has not confirmed it yet: no other march is ordered until it has. play_status says what became of it.' };
  if (outcome === 'unknown') return { next: 'Whether it left is not known yet: no other march is ordered until it is. play_status says what became of it.' };
  return {};
}
/** What this bridge never offers, though the guide explains it. */
export const NEVER_OFFERED = 'Never offered by this bridge: marching to a keep of your own choice, raiding or besieging villages, camps, and wide land. The guide explains them because you see them on the map.';

/** How a march can end (the rules\' eight outcomes), as a player reads it. */
const ENDS = Object.freeze({ Stays: 'held the field and stands there', Withdrew: 'lost the field and withdrew to the next tile', Bounced: 'was pushed back home without loss', Retreated: 'retreated home',
  Destroyed: 'was destroyed', BouncedUnranked: 'was sent home without loss: too many armies of your nation arrived there', Routed: 'was routed: half its troops and stamina are lost', BadSeal: 'was lost: its seal did not open' });
/** What became of a march whose answer was lost. */
const FOUND = Object.freeze({ landed: 'it did leave and is on its way', other: 'that army is on its way under another order', failed: 'the world refused it; the army did not move',
  expired: 'it never left; the army is where it was', never: 'it never left; the army is where it was', past: 'its arrival turn is over and nothing of it is left to see; look where the army stands' });

/** One line of the port's log (`step: 'march'`) as news for the player: `{turn, says, …}`, or null for a line that is none. */
export function marchNews(l) {
  if (l?.step !== 'march') return null;
  const at = typeof l.to === 'string' ? l.to.split(',').map(Number) : null, keep = at ? `the keep of province ${at[0]},${at[1]}` : 'the keep', c = l.castle ?? null;
  const more = { ...(at ? { to: spot({ p: at[0], q: at[1], tile: at[2] }) } : {}),
    ...(c ? { keep: { heldBy: nation(c.holder), guard: whole(c.guard), ...(nation(c.contender) ? { beingTakenBy: nation(c.contender), turnsHeld: c.progress, turnsNeeded: c.of } : {}) } } : {}) };
  if (l.what === 'answered') return { turn: l.turn ?? null, says: `the march whose answer was lost: ${FOUND[l.state] ?? l.state}` };
  // (what is told is how it stood in that turn: the count goes on, and the map has it)
  const map = at && l.end === 'Stays' && nation(c?.contender) ? { now: `get_map_view {"p":${at[0]},"q":${at[1]}} shows how many turns it has stood there by now` } : {};
  if (l.what === 'ended') return { turn: l.arrived ?? l.turn, says: `your army of ${whole(l.sent)} reached ${keep} and ${ENDS[l.end] ?? l.end}: ${whole(l.left)} left${l.stands === 'home' ? ', at home now' : ''}`, ...more, ...map };
  if (l.what === 'taken') return { turn: l.turn, says: `${keep} belongs to your nation now`, ...more };
  if (l.what === 'not-taken') return { turn: l.turn, says: `${keep} was not taken: your army stands there no longer`, ...more };
  return null;
}

/**
 * The news in the bridge's log lines, oldest first, of the world `season` alone: the port tells each end once, whichever
 * tool was asked then, and a desktop client starts a new bridge with every session, so lines of earlier starts count too.
 */
export const newsOf = (lines, season) => lines.filter(l => l?.season === season).map(marchNews).filter(Boolean);

/** The states of an army in its player's record (frontier-abi layout/province.rs, entry STATE); 1: it stands there. */
const FORMING = 2, GONE = 3;
/**
 * The player's own armies in turn `turn` for `play_status`, from the herald's record of the player (`/h/me`: `hosts`,
 * `transits`): where each one stands or forms, or when it arrives and, as far as `places` says, where. In the turn it leaves the
 * record still has it at home, and after its arrival `transits` holds it a little longer: the turn it arrives in tells the two apart.
 */
export function armiesOf(record, turn, places = null) {
  const on = new Map((record?.hosts ?? []).map(h => [String(h.id), h])), way = new Map((record?.transits ?? []).map(t => [String(t.host), t]));
  return [...new Set([...on.keys(), ...way.keys()])].map(id => {
    const h = on.get(id), t = way.get(id), m = places?.marches?.findLast(x => !x.end && String(x.host) === id) ?? null, unit = UNITS[h?.unit]?.name;
    const what = { id, ...(unit ? { unit } : {}), ...(h ? { troops: whole(h.troops / 1000) } : m ? { troops: whole(m.troops) } : {}) };
    if (!h || h.state === GONE || turn <= t?.arriveBell) return { ...what, onTheWay: true, ...(m ? { to: spot(m.to) } : {}), ...(t ? { arriveTurn: t.arriveBell } : {}) };
    return { ...what, at: { p: h.province[0], q: h.province[1], tile: h.tile }, ...(h.state === FORMING ? { forming: true } : {}) };
  });
}

/** The marches of `play_status`. `view`: the port's; `news`: newsOf. */
export function marchesView(view, places, news) {
  const under = places?.marches?.filter(m => !m.end).map(m => ({ kind: m.kind, troops: whole(m.troops), to: spot(m.to), leftInTurn: m.turn, arriveTurn: m.arriveBell }));
  return { open: view.paidNow, sentToday: view.sentToday, myLimitPerDay: view.perDay, onTheWay: under ?? view.onTheWay, ...(news.length ? { news: news.slice(-5) } : {}) };
}

/**
 * ⑬'s march port for ONE order the player asked for (`play_act {choice}`). ⑬'s runner keeps a turn back for a march that a
 * late province still holds up, and plans the march anew at every look: right for a resident that decides by itself, but
 * here somebody has decided.
 *   another order    no march is put before the runner, so its turn is not kept back for one
 *   muster           the player's to decide: the war rule's own bounds on it (none under 300 spearmen, no fourth army) are for
 *                    a resident that decides by itself, so the rule is left out
 *   march, defend    only to the keep the player was shown (`shown`: id → aimOf); else nothing is sent, and `changed()` is
 *                    what is on offer now: `{why, aim, march: tellMarch()}` (the caller notes it as shown once it has told it)
 *   suggested        the rule's own pick: the port as it is
 */
export function chosenWar({ port, choice, shown, places = () => null }) {
  let changed = null;
  return {
    changed: () => changed,
    async look(obs) {
      changed = null;
      const w = await port.look(obs);
      if (!w?.on || choice === 'suggested') return w;
      if (choice.startsWith('muster:')) return { on: false, why: 'the player asked for an army to be formed' };
      if (!isMarch(choice)) return { ...w, march: null, muster: null };
      const now = aimOf(w, places());
      if (!now || sameAim(shown.get(choice), now)) return w;
      changed = { why: now.id !== choice ? 'that march is not on offer any more; this one is' : shown.has(choice) ? 'this march is not the one you were shown any more (another keep, or its guard or the way there changed)' : 'you had not been shown yet where this army goes', aim: now, march: tellMarch(w, places()) };
      return { ...w, march: null };
    },
  };
}
