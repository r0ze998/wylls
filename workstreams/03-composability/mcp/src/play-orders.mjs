// (2026-12-26, launch) A player's own orders against what the world shows by now, for the local bridge (src/play-bridge.mjs).
//
// Its journal (13-citizens/resident/local/journal.mjs) goes by the answers it got. An answer can be lost, and the world's record
// follows the chain some seconds late; an entry and a first village are to be seen in that record, whatever was answered. So the
// bridge asks both: what landed is not asked for again while the record is late, and what the record shows has landed.
// KEY-FREE, and nothing here is asked of anybody.
import { enterWorld, openLines, OPEN_STATES, OPEN_LINE_MS } from '../../../13-citizens/resident/local/journal.mjs';
import { MARCH_ORDER } from '../../../13-citizens/resident/local/war.mjs';
import { FIRST_VILLAGE_ORDERS } from '../../../13-citizens/resident/devnet/transport.mjs';

/** What landed is in the world's record within that many seconds, as a rule: look again then. */
export const LOOK_AGAIN_SECS = 30;
/** So many turns the record may be late; from then on it is told, and played, as it stands. */
const LATE_TURNS = 2;

/** An entry or a first village: each counts at the operator, which pays one entry for a player, and only so many first villages. */
export const isFirst = line => ['join', 'home'].includes(line?.kind);
/** So long one of them that may have left is not given up for lost while the chain cannot be asked. (Any other order is after two minutes, whether anybody answered or not: the next one can do no harm.) */
export const UNHEARD_MS = 600_000;

const hasEntered = obs => obs.joined === true;
/** The places that a first village's order names: one that is given at once (PlaceHome), or up to three that are asked for (FileTicket). */
const placesIn = line => (line?.order === 'PlaceHome' ? [line.fields] : line?.order === 'FileTicket' ? line.fields?.sites ?? [] : []);
/** The player has asked for a first village, and that is not decided yet: the world's own record says so. */
const hasAsked = obs => obs.landStage === 'ticket';
/** Whether the world itself shows that the order of a journal line landed: the player is in, or its first village stands there, or is asked for. */
export const shows = (line, obs) => (line?.kind === 'join' && hasEntered(obs)) || (line?.order === 'FileTicket' && hasAsked(obs))
  || (!!obs.holding && placesIn(line).some(at => ['p', 'q', 'site'].every(k => Number(at?.[k]) === Number(obs.holding[k]))));

/**
 * The player's state `st` as an order finds it that somebody asks for now (changed in place, with the observation `obs`):
 *   * of this world: what the files hold of an earlier one counts no more;
 *   * an order that was given up as lost, and that the world shows, has landed;
 *   * an entry has used up no turn. The world counts none as the turn's order, and the runner leaves the turn open after one that
 *     landed at once: so is it after one that is seen to have landed later. (It is a player's first order: nothing else went before);
 *   * nor have tries that never left. A resident that decides by itself lets a turn go after three of them; here somebody asked,
 *     and what kept the order back has its own wait;
 *   * a place for a first village that was tried comes after the others, and again once every free one was tried: beside the
 *     newcomers a nation has few of them. (What holds back an order that was refused stays as it is);
 *   * that its places are asked for (`placeGone`) is remembered until the world's record shows the request, or the village.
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
  if (st.failures?.PlaceHome?.code === ASK_FOR_IT && (obs.holding || hasAsked(obs))) delete st.failures.PlaceHome;
  if (obs.homes?.length && obs.homes.every(x => st.triedHomes?.includes(`${x.p},${x.q},${x.site}`))) st.triedHomes = [];   // (brain.mjs homeSiteKey)
  return st;
}

/** An entry, a first village or a request for one that landed and that the world's record does not show yet, in words; null when there is none. (What became of a request is told from the second turn after its own on: 13-citizens brain.mjs TICKET_DECIDED_BELLS.) */
export function notShownYet(st, obs) {
  const l = Object.values(st.journal).find(x => x.state === 'landed' && obs.bell - x.bell < LATE_TURNS
    && ((x.kind === 'join' && !hasEntered(obs)) || (FIRST_VILLAGE_ORDERS.includes(x.order) && hasEntered(obs) && !obs.holding && !hasAsked(obs))));
  if (!l) return null;
  return `${l.kind === 'join' ? 'your entry landed' : l.order === 'FileTicket' ? 'your request for a first village landed' : 'your first village was founded'} in turn ${l.bell}; the world's record ${l.order === 'FileTicket' ? 'shows neither the request nor a village now' : 'does not show it yet'}: look again in half a minute`;
}

/** How often: that is the operator's own rule, and no answer of its gateway says it beforehand (permutation-gateway `--sponsor-village-tries`; a gateway that does not know that option pays for one). */
const HOW_OFTEN = 'The operator decides how many requests of one player it pays for: when it pays for no more of yours it says SponsorVillageUsed, and nothing is sent';
/** A request for a first village that was decided, and this player has none: what that means; null when there is no such request, or a later order. */
export function lostRequest(st, obs) {
  const l = Object.values(st.journal).findLast(isFirst);
  if (l?.order !== 'FileTicket' || l.state !== 'landed' || !hasEntered(obs) || obs.holding || obs.landStage !== 'joined' || obs.bell - l.bell < LATE_TURNS) return null;
  return `your request of turn ${l.bell} ended without a village: as a rule others asked for the same places, and the draw went to them. You can ask again now, for another place. ${HOW_OFTEN}`;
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

/**
 * What comes after a first village that may have left (`taken`: the relay took it), and when to look; nothing after another answer. One that was asked for is decided later:
 * `decidedIn`, in about so many seconds.
 */
export function villageNext(outcome, taken = false, decidedIn = null) {
  if (outcome === 'landed' && decidedIn !== null) return { next: `Your request is in. It is decided in about ${Math.max(1, Math.ceil(decidedIn / 60))} minutes. Where others asked for the same places a draw decides, and a request can end without a village: then you can ask again. play_status shows "village" once yours stands.`, askAgainInSecs: LOOK_AGAIN_SECS };
  if (outcome !== 'unknown') return {};
  return { next: `${taken ? 'The operator\'s relay took it, and the chain has not confirmed it yet' : 'Whether it left is not known yet'}: play_status shows "village" once it stands. No other order goes before that is known.`, askAgainInSecs: LOOK_AGAIN_SECS };
}

/** The gateway's codes for that word. */
export const NO_MORE = ['SponsorVillageUsed', 'SponsorVillageGuestUsed'];
/**
 * The operator's word that it pays for no more first villages of this player, as long as the world shows none, and what that means; null when it said no such thing, when the village
 * stands, and when it has paid for a later one. While such an order is held back that is the last word. Afterwards it was one: a gateway that does not know that option says it after the first
 * request, and the one that takes its place may pay for another.
 */
export function oneVillage(st, obs) {
  const no = FIRST_VILLAGE_ORDERS.map(o => st.failures[o]).filter(f => NO_MORE.includes(f?.code)), last = Object.values(st.journal).findLast(l => FIRST_VILLAGE_ORDERS.includes(l.order));
  if (obs.holding || hasAsked(obs) || !no.length || (last && !['refused', 'not-sent'].includes(last.state))) return null;
  const anew = 'A new player can begin: this bridge, started with another --dir, enters anew (within the operator\'s limits of the day).';
  if (!no.some(f => f.until > obs.bell)) return `When you last asked, the operator paid for no more first villages of this player (SponsorVillageUsed). You can ask once more: if it says the same again, nothing is sent and this player gets none from it. ${anew}`;
  return `The operator pays for no more first villages of this player: it has counted yours. If it stands, play_status shows it within a minute or two. If it failed on the chain, or was asked for and went to others, this player gets no other one from the operator. ${anew}`;
}

/** The program's word on a first village whose place is not free any more (permutation-frontier proc/citizen.rs `home_site`). The gateway hears it in its simulation: nothing is sent. */
const PLACE_GONE = 'TicketState';
/**
 * The relay's word on a place that would be given at once (`PlaceHome`) while the rent that it paid for an earlier request lies in the player's record: only a request (`FileTicket`)
 * uses that, and it pays no second one (permutation-gateway routes/relay.mjs). Nothing is sent.
 */
const ASK_FOR_IT = 'UseFileTicket';
/** Whether every place is to be asked for, one that would be given at once too: such a rent lies in the player's record (`rent`, in lamports), or the relay has said so and the record is late. */
export const mustAsk = (st, rent) => rent > 0n || st.failures.PlaceHome?.code === ASK_FOR_IT;
/**
 * A first village that was refused because its place is not free any more: another player took it a moment ago (the world's record shows a village some seconds late), or somebody's
 * request in the same province is not decided yet (none is given at once there before that: the next look asks for one). A resident lets such a turn go, and more turns after it; the page goes on to the next free place (controller.mjs
 * `homeSiteTaken`), and so may this player: its own place among the day's first villages is kept for ten minutes only. The place that was tried is not offered again.
 * (Both left in the same second: one fails on the chain. That turn is over; the next place can go in the turn after it. The operator's
 * book counts the failed one: permutation-gateway join-sponsor.mjs. It says itself when it pays for no more: `oneVillage`.)
 * A place that is to be asked for (`ASK_FOR_IT`) is free: it is offered again, now with a request.
 * Changes `st`; `before`: its `lastActBell` before this order. → what the player is told; null for any other order or answer.
 */
export function placeGone(st, { order, outcome, bell }, code = null, before = null) {
  const line = st.journal[`b${bell}`], hold = st.failures[order];
  if (!FIRST_VILLAGE_ORDERS.includes(order) || !line || !hold) return null;
  if (outcome === 'failed') {
    hold.until = bell;
    return { next: `It failed on the chain${order === 'PlaceHome' ? ': as a rule another village took this place in the same second' : ''}. You can ask again, for another free place, in the next turn. ${HOW_OFTEN}.` };
  }
  if (outcome !== 'refused' || (code !== PLACE_GONE && (code !== ASK_FOR_IT || order !== 'PlaceHome'))) return null;
  // (the program refuses no request because of its places: it has one of this player's already, or a village, and the world's record is late)
  if (order === 'FileTicket') return { next: 'The world has a request of yours already, or a village: play_status shows it in a minute or two.' };
  line.state = 'not-sent'; st.lastActBell = before; st.day.acts -= 1; delete st.failures.PlaceHome;
  if (code === ASK_FOR_IT) {
    st.triedHomes = st.triedHomes.slice(0, -1); st.failures.PlaceHome = { count: 0, until: 0, code };
    return { next: 'The operator has paid for an earlier request of yours, and what it paid still lies in your player\'s record: a new place is asked for with a request (FileTicket), which uses it, and decided in the next turn. Nothing was used up: look again (play_options) and choose, in this same turn. The same place can be asked for.' };
  }
  return { next: 'This place is not free any more: another village took it a moment ago, or a request in its province is being decided. Nothing was used up: look again (play_options) and choose the next free place, in this same turn.' };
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
