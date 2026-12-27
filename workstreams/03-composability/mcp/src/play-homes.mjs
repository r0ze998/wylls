// (2026-12-27, launch) WHERE A PLAYER BEGINS, for the local bridge (src/play-bridge.mjs).
//
// In a world whose newcomers begin side by side at its edge (World 4) this player's first village goes beside them: in the
// middle of that map it would never meet anybody. Which place that is, is no rule of this file. The part of the world's own
// residents says it (13-citizens/resident/devnet/homes.mjs), and that part asks the page's planner. So a request that is not
// decided yet, a place that was taken, a full province and one that cannot be read are here what they are on the page.
// While the edge is not open, and in every other world, the places are those around the middle, as before.
//
// What is added here is what a player hears while it has to wait, and when to look again.
// KEY-FREE: public reads only.
import { createDevnetHomes, WAITS } from '../../../13-citizens/resident/devnet/homes.mjs';
import { createHerald } from '../../../../permutation-server/web/frontier/herald.mjs';
import { seasonClock } from '../../../../permutation-server/web/frontier/clock.mjs';
import { ticketTimes } from '../../../../permutation-server/web/frontier/fland.mjs';
import { requestSites } from '../../../../permutation-server/web/frontier/home.mjs';
import { NATION_NAMES } from './world-guide.mjs';

/** The free places of the player's nation were looked for, and the world did not answer for them. */
export const NO_PLACES_READ = 'the places for your first village could not be read just now (the world did not answer): look again in half a minute';
/** While a request is not decided yet: look again when it is to be, `secs` from now, or after as long again as it is late already; in so many seconds at least and at most. */
const LEAST_SECS = 30, MOST_SECS = 600, lookIn = secs => Math.min(Math.max(Math.abs(secs), LEAST_SECS), MOST_SECS);

/** The world's files are read at its own address only: one that sends on to another is not followed, as everywhere in the bridge. */
const stay = (url, init) => globalThis.fetch(url, { ...init, redirect: 'error', credentials: 'omit' });
/** The world's public files, each asked for once: one look at the edge for several nations. */
const readOnce = h => {
  const kept = new Map(), once = (key, ask) => { if (!kept.has(key)) kept.set(key, ask()); return kept.get(key); };
  return { season: () => once('season', () => h.season()), overview2: ring => once(`ring ${ring}`, () => h.overview2(ring)), province: (p, q) => once(`${p},${q}`, () => h.province(p, q)) };
};
/**
 * The free places `homes` for a player who is to ask for each of them (play-orders.mjs `mustAsk`), as the page asks: the place, and up to two more of its province. Those that are given at
 * once become requests; the others are requests already.
 */
export const allAsked = homes => homes.map(x => (x.sites ? x : { ...x, sites: requestSites(x, homes, true) }));
const NOT_KNOWN = 'Whether another nation has room there could not be read just now: look again in half a minute';
const named = list => list.map(n => `${NATION_NAMES[n]} (--nation ${n})`).join(', ');

/**
 * → `{firstHome, anew(), says(obs, st, nowSecs), decidedIn(bell, nowSecs)}`. `firstHome`: for observe.mjs createObserver. `world`: transport.mjs
 * discoverDevnet's answer; `nation`: the one this player is of, or is to enter.
 */
export function createHomes({ herald, gateway, world, wallet, nation, now = () => Date.now(), log = () => {} }) {
  const part = (n, deps = {}) => createDevnetHomes({ herald, gateway, world, wallet, nation: n, afterMarker: false, now, fetch: stay, deps });
  let mine = part(nation), season = null, said = null, others = null;
  /** The other nations that have a free place there: asked once a turn, and only when this player's own has none. */
  const withRoom = async bell => {
    if (others?.bell !== bell) {
      const files = readOnce(createHerald({ base: herald, seasonId: world.lane.seasonId, fetch: stay })), look = n => part(n, { herald: files })({ season, faction: null, bell });
      const all = [0, 1, 2, 3, 4, 5].filter(n => n !== nation), seen = await Promise.all(all.map(look));
      others = { bell: seen.some(a => a?.wait === WAITS.unread) ? null : bell, list: all.filter((_, i) => seen[i]?.homes.length > 0) };   // (one that could not be read is asked for again)
    }
    return others;
  };
  /** Seconds until a request of turn `bell` is decided, about (a turn's requests are settled together, once its battles can be). */
  const decidedIn = (bell, nowSecs) => ticketTimes(seasonClock(season), bell).resultAbout - nowSecs;
  return {
    async firstHome(x) {
      season = x.season;
      const answer = await mine(x), why = answer?.wait ?? null;
      // (that part keeps an answer for a minute: one that could not be read is asked for again at the next look)
      if (why === WAITS.unread) mine = part(nation);
      if (why !== said) { said = why; if (why) log('home', { what: 'waits', bell: x.bell, why }); }
      return answer;
    },
    /** The next look reads what stands there now. */
    anew() { mine = part(nation); },
    decidedIn,
    /** Why no first village can be asked for now (`obs.homeWait`), in the words of this player, and in how many seconds to look again (null: that is not said). null: it can. */
    async says(obs, st, nowSecs) {
      if (!obs.homeWait) return null;
      if (obs.homeWait === WAITS.unread) return { why: NO_PLACES_READ, secs: LEAST_SECS };
      if (obs.homeWait === WAITS.asked) {
        const l = Object.values(st.journal).findLast(x => x.order === 'FileTicket' && x.state === 'landed'), at = l?.fields?.sites?.[0], secs = l ? decidedIn(l.bell, nowSecs) : LEAST_SECS;
        return { why: `your request for a first village${at ? ` in province ${at.p},${at.q}` : ''}${l ? ` (turn ${l.bell})` : ''} is not decided yet${secs > 0 && l ? `: that comes in about ${Math.ceil(secs / 60)} minutes` : ''}. play_status shows "village" once it stands; nothing else can be ordered before`, secs: lookIn(secs) };
      }
      if (obs.homeWait !== WAITS.full) return { why: `no first village can be asked for now: ${obs.homeWait}`, secs: null };
      const { list: room, bell: known } = await withRoom(obs.bell), full = `no place for a village of ${NATION_NAMES[nation]} is free beside the other newcomers of this world, and this bridge founds none far from everybody`;
      if (obs.joined === true) return { why: `${full}. It offers one as soon as a place is free there. ${room.length ? `A new player (this bridge, started with another --dir) can begin with another nation: there is room for ${named(room)}` : known === null ? NOT_KNOWN : 'No other nation has room there either'}`, secs: null };
      return { why: `${full}: so it does not enter either, and nothing is sent. ${room.length ? `There is room for ${named(room)}: start this bridge with that --nation` : known === null ? NOT_KNOWN : 'No other nation has room there now either: look again later'}`, secs: null };
    },
  };
}
