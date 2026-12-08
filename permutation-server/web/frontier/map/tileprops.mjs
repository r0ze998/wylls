// On-tile props (tile-props): the painter's hook. DECORATION ONLY — no rule, number, reward or site reads this.
// map/sprites.mjs asks `tilePropsNow()` for the picker; there is none until a page gives one (the walletless demo
// loads map/tileprops-scatter.mjs in its lazy chunk and calls setTileProps), so every other page draws as before
// and nothing of the props is in a first-load script but these lines.
//   setTileProps(pick, {selected, props}) pick(q, r, terrain, nb) → {flat, tall, wood, clear} | null (map/tileprops-scatter.mjs);
//                                 selected() → the page's selected tile {p, q, idx} or null (what stands there is hidden);
//                                 props: the roster (TILE_PROPS: each sprite's opaque `box` in its cell)
//   setTilePropsBiome(fn)         fn(q, r) → tile-art's look of the land there ('temperate' | 'sand' | 'snow' | 'ash' | 'mist' | 'swamp'): the
//                                 props follow it (cactus on sand, snowed firs on snow …); none given: 'temperate' everywhere
//   setTilePropsBlocked(keys)     "p,q,tile" strings whose standing props are not drawn (a pin of the page stands there)
//   tilePropsNow()                → {version, pick, blocked, selected, props, biomeAt} (version grows when the picker changes: model and ground re-read)
let pick = null, blocked = new Set(), version = 0, selected = null, props = null, biomeAt = null;

export function setTileProps(fn, { selected: sel = null, props: roster = null } = {}) {
  const next = typeof fn === 'function' ? fn : null;
  selected = next && typeof sel === 'function' ? sel : null;
  props = next ? roster : null;
  if (next === pick) return false;
  pick = next; version++;
  return true;
}

export function setTilePropsBiome(fn) { const next = typeof fn === 'function' ? fn : null; if (next === biomeAt) return false; biomeAt = next; version++; return true; }

export function setTilePropsBlocked(keys) {
  const next = new Set(keys ?? []);
  if (next.size === blocked.size && [...next].every(k => blocked.has(k))) return false;
  blocked = next;
  return true;
}

export function tilePropsNow() { return { version, pick, blocked, selected, props, biomeAt }; }
