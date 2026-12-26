// (2026-12-26, launch) A player's own orders against what the world shows by now, for the local bridge (src/play-bridge.mjs).
//
// Its journal (13-citizens/resident/local/journal.mjs) goes by the answers it got. An answer can be lost, and the world's record
// follows the chain some seconds late; an entry and a first village are to be seen in that record, whatever was answered. So the
// bridge asks both: what landed is not asked for again while the record is late, and what the record shows has landed.
// KEY-FREE, and nothing here is asked of anybody.
import { enterWorld, openLines, OPEN_STATES, OPEN_LINE_MS } from '../../../13-citizens/resident/local/journal.mjs';
import { MARCH_ORDER } from '../../../13-citizens/resident/local/war.mjs';

/** What landed is in the world's record within that many seconds, as a rule: look again then. */
export const LOOK_AGAIN_SECS = 30;
/** So many turns the record may be late; from then on it is told, and played, as it stands. */
const LATE_TURNS = 2;

/** An entry or a first village: the operator pays one of each for a player, so a second one is refused. */
export const isFirst = line => ['join', 'home'].includes(line?.kind);
/** So long one of them that may have left is not given up for lost while the chain cannot be asked. (Any other order is after two minutes, whether anybody answered or not: the next one can do no harm.) */
export const UNHEARD_MS = 600_000;

const hasEntered = obs => obs.joined === true;
/** Whether the world itself shows that the order of a journal line landed: the player is in, or its first village stands there. */
export const shows = (line, obs) => (line?.kind === 'join' && hasEntered(obs))
  || (line?.order === 'PlaceHome' && !!obs.holding && ['p', 'q', 'site'].every(k => Number(line.fields?.[k]) === Number(obs.holding[k])));

/**
 * The player's state `st` as an order finds it that somebody asks for now (changed in place, with the observation `obs`):
 *   * of this world: what the files hold of an earlier one counts no more;
 *   * an order that was given up as lost, and that the world shows, has landed;
 *   * an entry has used up no turn. The world counts none as the turn's order, and the runner leaves the turn open after one that
 *     landed at once: so is it after one that is seen to have landed later. (It is a player's first order: nothing else went before);
 *   * nor have tries that never left. A resident that decides by itself lets a turn go after three of them; here somebody asked,
 *     and what kept the order back has its own wait.
 */
export function asItIs(st, obs) {
  enterWorld(st, `${obs.seasonId}:${obs.genesisTs}`);   // (the runner's own word for a world)
  const lines = Object.values(st.journal);
  for (const l of lines) if (l.state === 'not-sent') l.attempts = 0;
  // (of several tries the last one, when no other is known to have landed, or may still)
  for (const kind of ['join', 'home']) {
    const its = lines.filter(l => l.kind === kind && shows(l, obs)), lost = its.findLast(l => l.state === 'expired-unknown');
    if (lost && !its.some(l => l.state === 'landed' || OPEN_STATES.includes(l.state))) lost.state = 'landed';
  }
  if (hasEntered(obs) && lines.every(l => l.kind === 'join')) st.lastActBell = -1;
  return st;
}

/** An entry or a first village that landed and that the world's record does not show yet, in words; null when there is none. */
export function notShownYet(st, obs) {
  const l = Object.values(st.journal).find(x => x.state === 'landed' && obs.bell - x.bell < LATE_TURNS
    && ((x.kind === 'join' && !hasEntered(obs)) || (x.order === 'PlaceHome' && hasEntered(obs) && !obs.holding)));
  if (!l) return null;
  return `${l.kind === 'join' ? 'your entry landed' : 'your first village was founded'} in turn ${l.bell}; the world's record does not show it yet: look again in half a minute`;
}

/** An entry or a first village that can land no more, and of which the chain, asked just now, said nothing: why no order goes yet; null when there is none. */
export function notHeardYet(st, nowMs) {
  const l = openLines(st).find(x => isFirst(x) && nowMs - (x.signedAtMs ?? 0) >= OPEN_LINE_MS);
  return l ? `the chain could not be asked just now what became of your ${l.kind === 'join' ? 'entry' : 'first village'} (turn ${l.bell}). It may have landed, so nothing is sent yet: look again in half a minute` : null;
}

/**
 * What comes after an entry that left, or that may have, and when to look; nothing for one that did not. `taken`: the relay took
 * it and named its transaction. (The operator keeps a place among the day's first villages for whoever enters, for ten minutes:
 * permutation-gateway join-sponsor.mjs VILLAGE_ROOM_SECS.)
 */
export function entryNext(outcome, taken = false) {
  const village = 'Your first village can go in this same turn: look again (play_options) in half a minute and choose its place. Do it within 10 minutes; later the first villages that the operator pays for today may be used up.';
  if (outcome === 'landed') return { next: `You are in. ${village}`, askAgainInSecs: LOOK_AGAIN_SECS };
  if (outcome === 'unknown') return { next: `${taken ? 'The operator\'s relay took your entry, and the chain has not confirmed it yet' : 'Whether your entry left is not known yet'}: play_status says "entered": true once you are in. ${village}`, askAgainInSecs: LOOK_AGAIN_SECS };
  return {};
}

/** What comes after a first village that may have left (`taken`: the relay took it), and when to look; nothing after another answer. */
export function villageNext(outcome, taken = false) {
  if (outcome !== 'unknown') return {};
  return { next: `${taken ? 'The operator\'s relay took it, and the chain has not confirmed it yet' : 'Whether it left is not known yet'}: play_status shows "village" once it stands. No other order goes before that is known.`, askAgainInSecs: LOOK_AGAIN_SECS };
}

/** The operator's word that it has counted a first village for this player already, as long as the world shows none, and what that means; null when it said no such thing, or when the village stands. */
export function oneVillage(st, obs) {
  if (obs.holding || !['SponsorVillageUsed', 'SponsorVillageGuestUsed'].includes(st.failures.PlaceHome?.code)) return null;
  return 'The operator pays one first village for each player, and has counted yours already. If it stands, play_status shows it within a minute or two. If it failed on the chain, this player gets no other one from the operator. A new player can begin: this bridge, started with another --dir, enters anew (within the operator\'s limits of the day).';
}

/** The program's word on a first village whose place is not free any more (permutation-frontier proc/citizen.rs `home_site`). The gateway hears it in its simulation: nothing is sent. */
const PLACE_GONE = 'TicketState';
/**
 * A first village that was refused because another player took its place a moment ago (the world's record shows a village some seconds late, and two newcomers of one
 * nation are shown the same place first). A resident lets such a turn go, and more turns after it; the page goes on to the next free place (controller.mjs
 * `homeSiteTaken`), and so may this player: its own place among the day's first villages is kept for ten minutes only. The place that was tried is not offered again.
 * (Both left in the same second: one fails on the chain. That turn is over; once, the next place can go in the turn after it. The operator's
 * book counts the failed one, though: permutation-gateway relay-attempts.mjs. So it may refuse the next: `oneVillage`.)
 * Changes `st`; `before`: its `lastActBell` before this order. → what the player is told; null for any other order or answer.
 */
export function placeGone(st, { order, outcome, bell }, code = null, before = null) {
  const line = st.journal[`b${bell}`], hold = st.failures.PlaceHome;
  if (order !== 'PlaceHome' || !line || !hold) return null;
  if (outcome === 'failed' && hold.count === 1) {
    hold.until = bell;
    return { next: 'It failed on the chain: as a rule another village took this place in the same second. Another free place can be asked for in the next turn. The operator pays one first village for each player, though, and may count this one: then it says SponsorVillageUsed.' };
  }
  if (outcome !== 'refused' || code !== PLACE_GONE) return null;
  line.state = 'not-sent'; st.lastActBell = before; st.day.acts -= 1; delete st.failures.PlaceHome;
  return { next: 'Another village took this place a moment ago. Nothing was used up: look again (play_options) and choose the next free place, in this same turn.' };
}

/**
 * What `expired-unknown` means for this order: nobody saw it land, and it cannot land any more. `named`: an answer named its
 * transaction, so the chain was asked (`line.unheard`: and did not answer). (What became of a march is told among the marches.)
 */
export function lostSays(line, named) {
  if (line.state !== 'expired-unknown' || line.order === MARCH_ORDER) return {};
  return { says: named && !line.unheard ? 'no landing was seen, and it cannot land any more'
    : `${named ? 'the chain did not answer when it was asked about it' : 'its answer was lost, so nobody could look for it'}. It cannot land any more, but it may have landed: ${line.kind === 'join' ? '"entered" shows it' : 'your village and its stores show it'}` };
}
