// ⑬ RESIDENT on DEVNET: WHERE ITS FIRST VILLAGE GOES (launch-lane3, 2026-12-27). KEY-FREE: public reads only.
//
// In a world whose newcomers begin side by side at its edge (World 4) a resident begins beside them, where the page would put a
// newcomer with its address: the page's own planner says where (web/frontier/home.mjs), in its order and with its word on a
// request that is not decided yet, a place that was taken, a full Province and one that cannot be read. Where a village stands
// already it is given at once (PlaceHome); elsewhere it is asked for, up to three places of the Province in one request
// (FileTicket), as the page does for a player whose first village the operator pays for.
//
// Until it may, the resident waits, before its Join too: observe.mjs `homeWait`, runner.mjs `home-wait`. Why is said once here,
// and again only when the reason is another one:
//   the marker   World 4's judge posts its unexplored marker when the first village stands on that land
//                (docs/frontier/devnet/WORLD4-JUDGES.md), and that village is to be a person's. What counts is the judge's public
//                answer, GET <gateway>/f/goals/state, read as the page reads it. An answer that does not come or does not read,
//                that is another world's or no World 4 judge's, or that says nothing of a marker, is no "posted"
//   the land     its ring is not open, or not readable now; or no place of the resident's nation is free there but one far from
//                everybody (home.mjs homeFar): the page says that to a person, who decides, and a resident does not
//
// Every other world: null, nothing is asked, and the resident begins around the middle as before (public.mjs publicHomes).
//
// Not for the operator's residents alone: whoever plays an AI in such a world (an outside AI's bridge) hands
// `createDevnetHomes({…, afterMarker: false})` to observe.mjs createObserver as `firstHome`; the brain and the step do the rest. Such
// a player waits for no marker, and as long as the edge is not open it begins around the middle: as the page has it for a person.
import { createHerald } from '../../../../permutation-server/web/frontier/herald.mjs';
import { planHomes, homePlaceOf, homeRingsOf, homeAtOnce, homeFar, requestSites } from '../../../../permutation-server/web/frontier/home.mjs';
import { pacingOf } from '../../../../permutation-server/web/frontier/fpacing.mjs';
import { devnetPlayOf, devnetWide, RIM_RING } from '../../../../permutation-server/web/frontier/fdevnetplay.mjs';
import { worldOf, contiguousRings } from '../../../../permutation-server/web/frontier/map/world.mjs';
import { probeGoals, sameWorld, markerOf } from '../../../../permutation-server/web/frontier/hud/worldgoals.mjs';

/** Within a turn the world is asked again at most this often. */
export const LOOK_EVERY_MS = 60_000;
/** All the free places of the Province, in the page's order: the brain leaves out those it tried. */
const EVERY_PLACE = 12;
export const WAITS = Object.freeze({
  marker: 'the unexplored marker of this world is not posted yet: no village of mine before it is',
  judge: 'the judge of this world does not say now whether its unexplored marker is posted: no village of mine before it does',
  closed: 'the edge of this world, where its newcomers begin, is not open yet',
  unread: 'the land where the newcomers of this world begin is not readable now',
  full: 'no place of my nation is free beside the newcomers of this world',
  asked: 'my request for a village is not decided yet',
});
const wait = why => ({ homes: [], wait: why });

/** Whether the newcomers of `season` begin side by side at the edge of its map, once that is open: its first villages may be given at once, and its map grows to ring 128 (World 4; no world before it). */
export const beginsAtEdge = season => pacingOf(season).firstHomeAtOnce && Number(season?.conquestParams?.rMaxCeiling) === RIM_RING;

/**
 * → `firstHome({season, faction, bell, landStage})` for observe.mjs: null in every other world, else `{homes, wait}`: the places
 * `[{p, q, site, sites?}]` in the page's order (`sites`: what the request names, where it is asked for and not given at once), or none
 * and why. `season`: the decoded Season; `faction` null: not in the world yet, then `nation` counts, the one it is to join.
 * `world`: transport.mjs discoverDevnet's answer; `wallet`: the resident's address. `afterMarker` false (somebody else's player, not a
 * resident of the operator's): neither the marker is waited for nor the edge (null until it is open), as the page does not. `deps` (tests): `{herald}`.
 */
export function createDevnetHomes({ herald: base, gateway, world, wallet, nation, afterMarker = true, log = () => {}, now = () => Date.now(), fetch: f = (...a) => globalThis.fetch(...a), deps = {} }) {
  const { identity, lane } = world, herald = deps.herald ?? createHerald({ base, fetch: f, seasonId: lane.seasonId });
  const devnetPlay = devnetPlayOf(world.info, { origin: gateway, programId: identity.programId, season: identity.seasonAddress, seasonId: lane.seasonId, rulesetHash: world.rulesetHash });
  const judge = (url, init) => f(url, { ...init, signal: AbortSignal.timeout(12_000), redirect: 'error', credentials: 'omit' });
  let posted = !afterMarker, last = null, said = null;   // (a marker once posted stays: it is not asked for again)

  async function look({ season, faction, bell, landStage }) {
    if (landStage === 'ticket') return wait(WAITS.asked);
    if (!posted) {
      const b = await probeGoals({ base: `${gateway}/f`, fetch: judge });
      const marker = b.read === 'ok' && sameWorld({ season, pin: { programId: identity.programId } }, b.goals) && b.goals.world4?.judges ? markerOf(b.goals) : null;
      posted = marker?.posted === true;
      if (!posted) return wait(marker ? WAITS.marker : WAITS.judge);
    }
    const s = await herald.season();   // (again: its rings open while the resident lives)
    if (!s.ok) return wait(WAITS.unread);
    const map = worldOf(s.record), FS = { season: s.season, overviews: new Map(), devnetWide: devnetWide({ devnetPlay, record: s.record, world: map }) };
    if (!FS.devnetWide) return afterMarker ? wait(WAITS.closed) : null;
    const rim = await herald.overview2(RIM_RING);
    if (!rim.ok) return wait(WAITS.unread);
    FS.overviews.set(RIM_RING, rim);
    const provinces = new Map();
    const { candidates, error } = await planHomes({ overviews: FS.overviews, faction, nowBell: bell, place: homePlaceOf(FS), ringsOpen: homeRingsOf(FS, contiguousRings(map)), seed: `${wallet}|0`, max: EVERY_PLACE,
      read: async (p, q) => { const e = await herald.province(p, q), pv = e.ok ? e.province ?? null : null; provinces.set(`${p},${q}`, pv); return pv; } });
    if (error === 'Unavailable') return wait(WAITS.unread);
    if (!candidates.length || homeFar(FS, candidates[0])) return wait(WAITS.full);
    const atOnce = homeAtOnce(s.season, provinces.get(`${candidates[0].p},${candidates[0].q}`), bell);
    return { homes: candidates.map(h => ({ p: h.p, q: h.q, site: h.site, ...(atOnce ? {} : { sites: requestSites(h, candidates, true) }) })), wait: null };
  }

  return async function firstHome({ season, faction = null, bell, landStage = null }) {
    if (!beginsAtEdge(season)) return null;
    const of = faction ?? nation, at = now();
    if (last?.of === of && last.bell === bell && last.landStage === landStage && at - last.at < LOOK_EVERY_MS) return last.answer;
    let answer;
    try { answer = await look({ season, faction: of, bell, landStage }); } catch { answer = wait(WAITS.unread); }
    last = { of, bell, landStage, at, answer };
    const why = answer?.wait ?? null;
    if (why !== said) { said = why; if (said) log('home', { what: 'waits', bell, why }); }
    return answer;
  };
}
