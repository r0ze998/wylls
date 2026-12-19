// village-bld-wire (owner r0ze 2026-12-08 20:15 「ガンガン進めて」): the bigger village buildings on the demo's map.
// Started from the lazy chunk (pathfx-lazy.mjs; page-app.mjs) — not part of the first-load budget (demo/check.mjs).
// VISUAL ONLY: it hands the map a painter (map/buildings2.mjs through map/tilebuild.mjs setBuildingArt) and an effects
// painter on the page's fx engine; it never reads or writes the world's state. ?bld2=off: nothing is installed and no
// art is fetched — the map draws the code art exactly as before (the way back, and the "before" of the stills/fps).
import { createBuildings2 } from '../../../permutation-server/web/frontier/map/buildings2.mjs';

export const bld2Off = (search = globalThis.location?.search ?? '') => { try { return new URLSearchParams(search).get('bld2') === 'off'; } catch { return false; } };

/** Start. `fx`: the page's fx engine (fx/engine.mjs), `invalidate`: fstate.mjs's. Returns stop. */
export function startBuildings2({ fx = null, invalidate = null, fetch: get = globalThis.fetch } = {}) {
  if (bld2Off()) return () => {};
  let pend = null;
  // (an image came in: re-install — the art's version grows, the map's still layers repaint — at most every 250 ms)
  const changed = () => { if (pend) return; pend = setTimeout(() => { pend = null; art.install(); invalidate?.('map'); }, 250); };
  const art = createBuildings2({ onChange: changed });
  art.install();
  const offFx = fx?.onPaint ? fx.onPaint('over', art.overPainter) : () => {};
  invalidate?.('map');
  // the sprites of village-bld-art, when this build has them (none: the placeholder stays)
  const base = art.base ?? null;
  if (get && base) {
    get(new URL('manifest.json', base).href).then(r => (r.ok ? r.json() : null)).then(m => { if (m && art.setManifest(m)) { art.install(); invalidate?.('map'); } }, () => { /* no manifest: placeholder */ });
  }
  globalThis.__wyllsBld2 = art;   // (for the checks: __wyllsDemo is frozen)
  return () => { offFx(); art.uninstall(); if (pend) clearTimeout(pend); invalidate?.('map'); };
}
