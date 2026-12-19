// AI General arena: fog of war on a General's world proxy (owner Q-V703-3 (b), 2026-12-11) — a General reads the world
// through the same sight the operator AI uses for its own view (local-play-goals-digest.mjs / local-play-operator-march.mjs
// residentSeenKeeps): anchors = its own villages + its nation's held provinces (map/fog.mjs nationAnchors over the
// herald's control snapshot), hosts left out ("a smaller sight, never a larger one"), the page's survey
// (map/survey.mjs buildSurvey) with the General's own memory of tiles seen before.
//
// F-D1 (fix-703-fd): the proxy is DENY-BY-DEFAULT — arena/general-routes.mjs names every route a General may use and
// its fog rule; this file is the sight those rules ask (`has(p, q)`, `wallet`).
// What the proxy does with it (province level — the page masks inside a province too; the proxy cannot re-encode a
// record, so it answers whole or not at all):
//   - `/h/province/P,Q/*` and `/h/keep/P,Q.json`: passed only for a province IN SIGHT now (survey level 3); otherwise
//     404 `FoggedOut` (no last-known copy is served: smaller, never larger);
//   - the herald's diff socket `/h/ws` is refused for a General (a live stream of every province cannot be filtered);
//   - the aggregate reads (`/h/season`, `/h/status`, `/h/control…`, `/h/overview2/…`, `/h/me/<own key>`) pass, as they
//     pass for the operator AI (its target finder reads the herald's unfogged keeps: flag-keeps-ai's documented rule).
// (owner Q-V703b-1 (a), 2026-12-18) a joined General with no village also has its own nation's heartland home
// provinces in sight — the provinces the page reads for a first home — so that query is not 0 sites. Once it has a
// village, the sight is the ordinary one again.
// BUILT, NOT LIVE-VERIFIED (no compatible binaries in this run): tested against a herald stand-in only.
import { anchorsOf, buildSurvey, remember } from '../../../../permutation-server/web/frontier/map/survey.mjs';
import { nationAnchors, provinceMaxes } from '../../../../permutation-server/web/frontier/map/fog.mjs';
import { homeNation, ringProvinces } from '../../../../permutation-server/web/frontier/fgeo.mjs';

/** The wide land's first ring (local-play-operator-march.mjs WIDE_FIRST_RING; a test holds the two equal). */
export const FOG_RINGS_OPEN = 129;
/** ★ how long one computed sight is reused (ms). */
export const SIGHT_TTL_MS = 5_000;
/** The survey level of a province in sight (map/survey.mjs L3). */
const IN_SIGHT = 3;
/**
 * A first home is the heartland (rings 2..heartlandMaxRing; 3 in every preset here), never the wide map. A season that
 * names a larger ring is cut here so one sight read cannot walk the whole 128-ring map. Real seasons are inside the cap,
 * so the provinces match the page's `publicHomes` (external-resident/public.mjs).
 */
const HEARTLAND_RING_CAP = 16;

/**
 * The page's first-home placement (home.mjs `seasonPlace`), kept here so the proxy does not import the planner.
 * Placement 0 (or none): the wedge (`homeNation` with no place). Placement 2 is the dispersed rule, as PlaceHome.
 */
function pageSeasonPlace(season) {
  const cq = season?.conquestParams ?? season ?? {};
  const placement = Number(cq.placement ?? 0), seed = season?.genesisSeed ?? cq.genesisSeed;
  if (placement === 0) return undefined;
  return { placement: placement === 2 ? 1 : placement, heartlandMaxRing: Number(cq.heartlandMaxRing ?? 3), genesisSeed: seed };
}

/**
 * Provinces the page reads for a first home of `faction` (publicHomes: rings 2..heartlandMaxRing, `homeNation` ===
 * faction). Unreadable season or faction → [] (smaller, never a guess).
 */
async function heartlandHomeProvinces(herald, faction) {
  if (!Number.isInteger(faction) || faction < 0 || faction > 5 || typeof herald.season !== 'function') return [];
  let s;
  try { s = await herald.season(); } catch { return []; }
  if (!s?.ok || !s.season) return [];
  const place = pageSeasonPlace(s.season);
  const hmr = Number(place?.heartlandMaxRing ?? s.season?.conquestParams?.heartlandMaxRing ?? 3);
  if (!Number.isFinite(hmr) || hmr < 2) return [];
  const top = Math.min(hmr, HEARTLAND_RING_CAP);
  const out = [];
  for (let r = 2; r <= top; r++) for (const pr of ringProvinces(r)) if (homeNation(pr.p, pr.q, place) === faction) out.push(pr);
  return out;
}

/** `/h/province/P,Q/…` or `/h/keep/P,Q.json` → {p, q}; anything else → null (not a per-province read). */
export function provinceOfPath(path) {
  const m = /^\/h\/(?:province\/(-?\d+),(-?\d+)\/[^/]+|keep\/(-?\d+),(-?\d+)\.json)$/.exec(path);
  if (!m) return null;
  return { p: Number(m[1] ?? m[3]), q: Number(m[2] ?? m[4]) };
}

/**
 * One General's sight over the herald (`herald`: web/frontier/herald.mjs createHerald over the world's herald): `me(wallet)`
 * and `control()`. → `{allows(path) → Promise<boolean>, sight() → Promise<Set "p,q">}`.
 */
export function createGeneralSight({ wallet, herald, now = () => Date.now(), ttlMs = SIGHT_TTL_MS }) {
  const memory = new Set();   // tiles seen before (the page's device memory; this proxy's, gone with the world)
  let cached = null, at = -Infinity, pending = null;
  async function compute() {
    const me = await herald.me(wallet);
    if (!me?.ok || !me.citizen) return new Set();   // not joined yet: nothing in sight
    const faction = Number(me.citizen.faction);
    const villages = (me.holdings ?? []).filter(h => Number.isInteger(h.tile)).map(h => ({ p: h.p, q: h.q, tile: h.tile, tier: h.tier ?? 0 }));
    let territory = [];
    try { const c = await herald.control(); if (c?.ok) territory = (c.control?.provinces ?? []).filter(x => x.control === faction).map(x => ({ p: x.p, q: x.q })); } catch { /* no control read: own villages only */ }
    const anchors = anchorsOf({ villages, hosts: [], extraAnchors: nationAnchors({ villages: [], territory }) });
    const survey = buildSurvey({ ringsOpen: FOG_RINGS_OPEN, anchors, memory });
    remember(memory, survey);
    const out = new Set();
    for (const [k, lv] of provinceMaxes(survey)) if (lv >= IN_SIGHT) out.add(k);
    // (owner Q-V703b-1 (a), 2026-12-18) a joined General with no village yet cannot read the heartland through the
    // fog, so the page's first-home query (`publicHomes`) came back with 0 sites. Those provinces of its own nation
    // are in sight until it has a village — the same provinces the page reads, not the whole map. A General who
    // already has a village keeps the ordinary sight (own village + held provinces) and is not handed the heartland.
    if (villages.length === 0) for (const pr of await heartlandHomeProvinces(herald, faction)) out.add(`${pr.p},${pr.q}`);
    return out;
  }
  async function sight() {
    if (cached && now() - at < ttlMs) return cached;
    pending ??= compute().then(s => { cached = s; at = now(); return s; }).finally(() => { pending = null; });
    return pending;
  }
  return Object.freeze({
    sight,
    /** The General's own play key (general-routes.mjs 'own-wallet'). */
    wallet,
    /** Is province P,Q in sight now? An unreadable sight shows nothing. */
    async has(p, q) {
      if (!Number.isSafeInteger(p) || !Number.isSafeInteger(q)) return false;
      try { return (await sight()).has(`${p},${q}`); } catch { return false; }
    },
    async allows(path) {
      const pq = provinceOfPath(path);
      if (!pq) return true;
      try { return (await sight()).has(`${pq.p},${pq.q}`); } catch { return false; }   // an unreadable sight shows nothing
    },
  });
}
