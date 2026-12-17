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
// BUILT, NOT LIVE-VERIFIED (no compatible binaries in this run): tested against a herald stand-in only.
import { anchorsOf, buildSurvey, remember } from '../../../../permutation-server/web/frontier/map/survey.mjs';
import { nationAnchors, provinceMaxes } from '../../../../permutation-server/web/frontier/map/fog.mjs';

/** The wide land's first ring (local-play-operator-march.mjs WIDE_FIRST_RING; a test holds the two equal). */
export const FOG_RINGS_OPEN = 129;
/** ★ how long one computed sight is reused (ms). */
export const SIGHT_TTL_MS = 5_000;
/** The survey level of a province in sight (map/survey.mjs L3). */
const IN_SIGHT = 3;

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
