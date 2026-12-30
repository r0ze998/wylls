// WHEN A MARCH WOULD ARRIVE, for the War's next-step button (nextbtn.mjs). A win by science is announced ten turns before it
// comes (r0ze 2026-12-29) and a march to a castle takes three to eight: the button names a march only while it gets there in
// time. The march card's own planner and clock (controller.mjs setDestination), so the card that opens says the same turn.
// A read: no place is chosen, nothing is sent. Handed to the button by page-app.mjs — an import of these first-load modules
// from the button's own chunk would split the first load anew.
import { planRoute, earliestBell, arrivalWindow, departMargin } from '../../../permutation-server/web/frontier/fmarch.mjs';
import { minLeadOf } from '../../../permutation-server/web/frontier/fpacing.mjs';
import { withRoads, holdingTechs } from '../../../permutation-server/web/frontier/flocalplay-research.mjs';
import { palisadeHexesOf } from '../../../permutation-server/web/frontier/s1walk.mjs';
import { centreIsLand, closedPlaceOf } from '../../../permutation-server/web/frontier/map/world.mjs';
import { centreKernel, kernel as loadKernel } from '../../../permutation-server/web/frontier/wasm.mjs';

/**
 * `FS`: the page's store. → `(host, to) => turn`: the turn on which `host` (hud/subject.mjs ownHosts) would arrive at `to`
 * (`{p, q, tile}`) if it left now; Infinity when no march of one leg reaches it; null while that cannot be told: the page has
 * the rules module (`load`) only once a march got a destination, so the first question fetches it. A route is worked out
 * once a turn for each host and place.
 */
export function arrivalsOf(FS, { plan = planRoute, load = loadKernel } = {}) {
  const kept = new Map();
  let turn = null, own = null, asked = false;
  return (host, to) => {
    const { season, clock, chain } = FS ?? {};
    if (!season || !clock || !host || !to) return null;
    const k = FS.kernel ?? own;
    if (!k) {
      if (!asked) { asked = true; load().then(x => { own = centreKernel(x, centreIsLand(season)); }, () => { asked = false; }); }
      return null;
    }
    if (FS.nowBell !== turn) { turn = FS.nowBell; kept.clear(); }
    const key = [host.p, host.q, host.tile, host.unit, to.p, to.q, to.tile].join();
    if (!kept.has(key)) {
      let secs = null;
      try {
        const r = plan(k, { from: { p: host.p, q: host.q, tile: host.tile }, to, unit: host.unit, seeds: (FS.record?.rings ?? []).map(x => ({ ring: x.d, seed: x.seed })), blocked: palisadeHexesOf(FS), closed: closedPlaceOf(FS) });
        secs = r?.ok ? withRoads(r.route, holdingTechs(host.holding, FS.citizen?.faction)).secs : ['Path', 'NoPath'].includes(r?.code) ? Infinity : null;
      } catch { secs = null; }
      kept.set(key, secs);
    }
    const secs = kept.get(key);
    if (secs === null || secs === Infinity) return secs;
    const early = earliestBell(k, { lead: minLeadOf(season), genesisTs: clock.genesisTs, departTs: (chain?.now?.() ?? 0) + departMargin(chain?.rate), secs });
    return early === null ? null : arrivalWindow(season, FS.nowBell ?? 0, early).min;
  };
}
