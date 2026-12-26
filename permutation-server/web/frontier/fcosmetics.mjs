// Cosmetics that only their owner sees (item 25 slice 4, owner decision Q3 (a) of 2026-12-07; the design is
// docs/frontier/COSMETICS-OWNER-ONLY.md).
//
// A cosmetic is a look a player puts on their OWN village, their OWN hosts or their OWN name plate ("banner"). It is
// drawn on that player's page and nowhere else: every other page, and every picture made for someone else, shows the
// default look. So a look never tells a person from an AI resident: nobody else can see who wears one.
//
// How that is kept:
//   1. The choice lives in this browser's localStorage, under the world and the viewer's own address. It is never put
//      in a request, an order, a chat line, a record or a URL: no other page has anything to draw. This file asks
//      nothing of the network and nothing else writes the key.
//   2. A page draws a look only through `cosmeticsView`: the one gate. It answers a look for a record of the viewer's
//      own (a village among the viewer's holdings, a host among the viewer's own hosts) and null for every other
//      record — also for a nation-mate's: "own" is the player, never the nation.
//   3. A page that is not the player's own live view has no looks at all: no viewer, a spectator's page, the whole-map
//      view (`showAll`), a sample or a picture made to be shared (`shared`).
// No shop, no payment and no chain change: the catalogue below is all there is and every look in it is free.

/** What a look can be put on. */
export const COSMETIC_SLOTS = Object.freeze(['village', 'host', 'banner']);
/** The looks of each slot (null — "none" — is always a choice and is the default). */
export const COSMETICS = Object.freeze({
  village: Object.freeze(['lanterns', 'garland']),
  host: Object.freeze(['plume', 'pennon']),
  banner: Object.freeze(['gilt', 'laurel']),
});
export const COS_PREFIX = 'ps-fcos:';
/** The storage key of a viewer's choice in a world: `viewer` is the address the page plays as. */
export const cosKey = ({ cluster, programId, seasonId }, viewer) => `${COS_PREFIX}${cluster}:${programId}:${seasonId}:${viewer}`;
export const COS_DEFAULTS = Object.freeze({ v: 1, village: null, host: null, banner: null });

const known = (slot, id) => (typeof id === 'string' && COSMETICS[slot]?.includes(id) ? id : null);
const clean = x => { const out = { ...COS_DEFAULTS }; for (const s of COSMETIC_SLOTS) out[s] = known(s, x?.[s]); return out; };
const plainStorage = { get(k) { try { return globalThis.localStorage?.getItem(k) ?? null; } catch { return null; } }, set(k, v) { try { globalThis.localStorage.setItem(k, v); return true; } catch { return false; } } };

/** The stored choice under `key` (a look this build does not know, or anything unreadable, is "none"). */
export function loadCosmetics(storage, key) {
  if (!key) return { ...COS_DEFAULTS };
  try { const raw = (storage ?? plainStorage).get(key); return clean(raw ? JSON.parse(raw) : null); } catch { return { ...COS_DEFAULTS }; }
}
/** Store `patch` (`{slot: look | null}`) over the choice under `key`; the choice as it now stands. */
export function saveCosmetics(storage, key, patch) {
  const next = clean({ ...loadCosmetics(storage, key), ...patch });
  if (key) { try { (storage ?? plainStorage).set(key, JSON.stringify(next)); } catch { /* not stored: the choice lasts as long as the page */ } }
  return next;
}

const NONE_FN = () => null;
/** A page with no looks: every question answers null. */
export const NO_COSMETICS = Object.freeze({ on: false, choice: Object.freeze({ ...COS_DEFAULTS }), village: NONE_FN, banner: NONE_FN, host: NONE_FN, card: NONE_FN });
const villageKey = (p, q, tile) => `${Number(p)},${Number(q)},${Number(tile)}`;

/**
 * The gate. `choice` is the stored choice of `viewer` (the address this page plays as); `holdings` the viewer's own
 * villages (`[{p, q, tile}]`: the page's `FS.holdings`, read for that address); `mode` the page's ('play' is the only
 * one with looks); `showAll` the whole-map view; `sample` a sample laid over the page's records; `shared` a picture or
 * text made to be shown to someone else (a recap, a share card, a capture the page makes).
 *
 * The view answers, each a look's name or null:
 *   village({p, q, tile})   the look of the village on that tile — null unless it is one of the viewer's own;
 *   banner({p, q, tile})    the look of that village's name plate — the same rule;
 *   host(ids, ownHosts)     the look of a host token made of the hosts `ids` — null unless there is at least one and
 *                           EVERY one is in `ownHosts`, the viewer's own hosts' ids (map/viewer.mjs `hostIds`: by the
 *                           holding, never by the nation);
 *   card({p, q, tile})      the looks to name on that village's card (`{village, host, banner}`) — null unless own.
 */
export function cosmeticsView({ choice = null, viewer = null, holdings = [], mode = 'play', showAll = false, sample = false, shared = false } = {}) {
  if (!viewer || mode !== 'play' || showAll || sample || shared) return NO_COSMETICS;
  const c = Object.freeze(clean(choice));
  if (!COSMETIC_SLOTS.some(s => c[s])) return NO_COSMETICS;
  const own = new Set((holdings ?? []).filter(h => h && Number.isInteger(h.p) && Number.isInteger(h.q) && Number.isInteger(h.tile)).map(h => villageKey(h.p, h.q, h.tile)));
  const mine = v => !!v && own.has(villageKey(v.p, v.pq ?? v.q, v.tile ?? v.idx));
  return Object.freeze({
    on: true, choice: c,
    village: v => (mine(v) ? c.village : null),
    banner: v => (mine(v) ? c.banner : null),
    host: (ids, ownHosts) => (c.host && Array.isArray(ids) && ids.length > 0 && typeof ownHosts?.has === 'function' && ids.every(id => ownHosts.has(String(id))) ? c.host : null),
    card: v => (mine(v) ? c : null),
  });
}

// ---- the page's view (one for a page; a page that never installs one has no looks) --------------------------------
let source = null, rev = 0, memo = { rev: -1, view: NO_COSMETICS };
function facts() { try { return source ? source.read() ?? null : null; } catch { return null; } }
const playable = f => !!f?.key && !!f.viewer && (f.mode ?? 'play') === 'play' && !f.showAll && !f.sample;
/**
 * Give the page's facts: `read()` → {key (cosKey; null with no viewer or no world), viewer, holdings, mode, showAll,
 * sample}; `storage` ({get, set}; localStorage without it). Returns `{choose(slot, look)}`: the choice as it then
 * stands, or null where there is nobody to choose for.
 */
export function installCosmetics({ read, storage = null } = {}) {
  source = typeof read === 'function' ? { read, storage: storage ?? plainStorage } : null;
  rev += 1;
  return {
    choose(slot, look) {
      const f = facts();
      if (!playable(f) || !COSMETIC_SLOTS.includes(slot)) return null;
      const next = saveCosmetics(source.storage, f.key, { [slot]: known(slot, look) });
      rev += 1;
      return next;
    },
  };
}
/** The viewer's stored choice for the picker on their own village's card; null on a page with nobody to choose for. */
export function cosmeticsPicker() {
  const f = facts();
  return playable(f) ? loadCosmetics(source.storage, f.key) : null;
}
/**
 * The page's view now (NO_COSMETICS for a page without one). `shared: true` for anything made to be shown to others.
 * (The stored text is read when the viewer, the world, the holdings or the page's mode change and after a choice made
 * on this page: not at every frame.)
 */
export function cosmeticsNow({ shared = false } = {}) {
  if (shared || !source) return NO_COSMETICS;
  const f = facts();
  if (!playable(f)) return NO_COSMETICS;
  if (memo.rev !== rev || memo.key !== f.key || memo.holdings !== f.holdings) {
    memo = { rev, key: f.key, holdings: f.holdings, view: cosmeticsView({ choice: loadCosmetics(source.storage, f.key), viewer: f.viewer, holdings: f.holdings, mode: f.mode ?? 'play', showAll: !!f.showAll, sample: !!f.sample }) };
  }
  return memo.view;
}

// ---- the pictures (canvas; world px) ------------------------------------------------------------------------------
const GOLD = '#e9c15a', GOLD_DARK = '#8a6a1c', WARM = '#ffd98a', INK = 'rgba(10,20,18,.7)';
const GARLAND = Object.freeze(['#e9c15a', '#f3efe2', '#d9694f', '#f3efe2', '#6fb7a6']);

/**
 * A village's look, over the village as drawn: `(x, y)` the middle of its ground, `u` its unit (the tile radius times
 * the village's scale). Nothing for a look that is not in the catalogue.
 */
export function paintVillageCosmetic(g, x, y, u, look) {
  if (!g?.save || !known('village', look)) return false;
  g.save();
  g.lineCap = 'round'; g.lineJoin = 'round';
  const n = 5, y0 = y + u * 0.2, sag = u * 0.1, x0 = x - u * 0.62, x1 = x + u * 0.62;
  const at = i => { const f = i / (n - 1); return { x: x0 + (x1 - x0) * f, y: y0 + sag * 4 * f * (1 - f) }; };
  // the string the lanterns or the flags hang from
  g.strokeStyle = INK; g.lineWidth = Math.max(0.6, u * 0.022);
  g.beginPath(); g.moveTo(x0, y0); g.quadraticCurveTo(x, y0 + sag * 2, x1, y0); g.stroke();
  for (let i = 0; i < n; i++) {
    const p = at(i);
    if (look === 'lanterns') {
      g.fillStyle = 'rgba(255,217,138,.28)'; g.beginPath(); g.arc(p.x, p.y + u * 0.05, u * 0.11, 0, Math.PI * 2); g.fill();
      g.fillStyle = WARM; g.strokeStyle = GOLD_DARK; g.lineWidth = Math.max(0.5, u * 0.016);
      g.beginPath(); g.arc(p.x, p.y + u * 0.05, u * 0.048, 0, Math.PI * 2); g.fill(); g.stroke();
    } else {
      g.fillStyle = GARLAND[i % GARLAND.length]; g.strokeStyle = INK; g.lineWidth = Math.max(0.4, u * 0.012);
      g.beginPath(); g.moveTo(p.x - u * 0.05, p.y); g.lineTo(p.x + u * 0.05, p.y); g.lineTo(p.x, p.y + u * 0.12); g.closePath(); g.fill(); g.stroke();
    }
  }
  g.restore();
  return true;
}

/**
 * A host token's look: `(x, y)` the token's foot, `s` its size (world px). The figure stands about 1.5 s tall
 * (people/units.mjs): the look is carried on a short staff over its right shoulder, above its head.
 */
export function paintHostCosmetic(g, x, y, s, look) {
  if (!g?.save || !known('host', look)) return false;
  g.save();
  g.lineCap = 'round'; g.lineJoin = 'round';
  const top = y - s * 1.86, px = x + s * 0.4;
  g.strokeStyle = INK; g.lineWidth = Math.max(0.6, s * 0.06);
  g.beginPath(); g.moveTo(px, y - s * 1.0); g.lineTo(px, top); g.stroke();
  g.strokeStyle = GOLD_DARK; g.lineWidth = Math.max(0.4, s * 0.035); g.stroke();
  g.fillStyle = look === 'plume' ? '#f3efe2' : GOLD; g.strokeStyle = GOLD_DARK; g.lineWidth = Math.max(0.4, s * 0.03);
  g.beginPath();
  if (look === 'plume') { g.moveTo(px, top); g.quadraticCurveTo(px + s * 0.52, top - s * 0.34, px + s * 0.2, top + s * 0.34); g.quadraticCurveTo(px + s * 0.1, top + s * 0.14, px, top); }
  else { g.moveTo(px, top); g.lineTo(px + s * 0.5, top + s * 0.13); g.lineTo(px, top + s * 0.27); g.closePath(); }
  g.fill(); g.stroke();
  g.restore();
  return true;
}

/** A name plate's look: the plate's box `{x, y, w, h}` as painted (world px), `k` one screen px in world px. */
export function paintBannerCosmetic(g, box, look, { k = 1 } = {}) {
  if (!g?.save || !box || !known('banner', look)) return false;
  g.save();
  g.lineCap = 'round'; g.lineJoin = 'round';
  if (look === 'gilt') {
    g.strokeStyle = GOLD_DARK; g.lineWidth = 3.2 * k; g.strokeRect(box.x - 2.5 * k, box.y - 2.5 * k, box.w + 5 * k, box.h + 5 * k);
    g.strokeStyle = GOLD; g.lineWidth = 1.6 * k; g.strokeRect(box.x - 2.5 * k, box.y - 2.5 * k, box.w + 5 * k, box.h + 5 * k);
  } else {
    for (const side of [-1, 1]) {
      const cx = side < 0 ? box.x - 5 * k : box.x + box.w + 5 * k, cy = box.y + box.h / 2;
      g.strokeStyle = GOLD_DARK; g.lineWidth = 1.2 * k; g.beginPath(); g.moveTo(cx, cy + 7 * k); g.quadraticCurveTo(cx + side * 4 * k, cy, cx, cy - 7 * k); g.stroke();
      g.fillStyle = '#9ec27a';
      for (let i = -2; i <= 2; i++) { g.beginPath(); g.ellipse(cx + side * 2.6 * k, cy + i * 3 * k, 2.6 * k, 1.3 * k, side * (0.5 + i * 0.12), 0, Math.PI * 2); g.fill(); }
    }
  }
  g.restore();
  return true;
}
