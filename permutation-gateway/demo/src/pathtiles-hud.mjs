// WYL-16 path-tiles: the win paths' tile art on the demo's map (web/frontier/map/pathtiles.mjs; docs/frontier/WYL16-PATHS.md).
// Reads the goal record the goal card reads (__wyllsDemo.world().goal(), every 1 s) and puts the default art of every
// path in the map's 'goal' layer: the great works at their stage, the unexplored marker, libraries, the council site,
// caravan and aid trails, peace banners, survey stakes. VISUAL ONLY: it reads the record, never the world's state.
// A path worker adds its own layer with setPathLayer('<path>', list); pathTileChanges(before, after) tells the moments.
import { setPathLayer } from '../../../permutation-server/web/frontier/map/pathtiles.mjs';
import { pathMemory, pathTilesFromGoal } from '../../../permutation-server/web/frontier/map/pathtiles-goal.mjs';
// (tile-paths: the paths' variations — big props round castles / work sites / the marker as a path goes on; this chunk only)
import { pathVarietyFromGoal } from '../../../permutation-server/web/frontier/map/pathtiles-variety.mjs';
import { tileSwitchOff } from '../../../permutation-server/web/frontier/map/tileswitch.mjs';
import { DIRECTIONS, locate, tileHex } from '../../../permutation-server/web/frontier/fgeo.mjs';

/** Start following the goal record (not with ?pathtiles=off in the address). `invalidate` is the page's (fstate.mjs): the map is asked to redraw when the art changes. Returns stop. */
export function startPathTiles({ FS = null, invalidate = null, every = 1000 } = {}) {
  // (?pathtiles=off: the map without the path art — the way back if a sprite reads badly, and the perf "before")
  try { if (new URLSearchParams(globalThis.location?.search ?? '').get('pathtiles') === 'off') return () => {}; } catch { /* no address */ }
  const mem = pathMemory();
  // (?pathvariety=off: the path art without the variations — the "before" of tile-paths, and the way back)
  const varietyOff = tileSwitchOff('pathvariety');   // (tiles-all: map/tileswitch.mjs — ?pathvariety=off|0, ?tiles=off)
  // (the page's terrain, FS.terrainOf: a library, the council or a peace banner is not put on water or a mountain)
  const buildable = t => { const x = FS?.terrainOf?.(t.p, t.q), n = x?.names?.[x.terrain?.[t.tile]]; return !n || !/^(water|mountain)/i.test(String(n)); };
  // (expansion 20:15: a land tile with water next to it — the only place a harbour stands; unknown terrain is not coast)
  const nameAt = (p, q, tile) => { const x = FS?.terrainOf?.(p, q); return x?.names?.[x.terrain?.[tile]] ?? null; };
  const coast = t => { const h = tileHex(t.p, t.q, t.tile); return DIRECTIONS.some(([dq, dr]) => { const l = locate(h.q + dq, h.r + dr); return /^water/i.test(String(nameAt(l.p, l.q, l.idx) ?? '')); }); };
  let busy = false;
  const tick = async () => {
    if (busy) return;
    busy = true;
    try {
      const live = await globalThis.__wyllsDemo?.world?.();
      const g = live?.goal ? live.goal() : null;
      if (g) {
        const base = pathTilesFromGoal(g, mem, { buildable });
        const a = setPathLayer('goal', base);
        // (a variation never stands on a barbarian camp's tile: its marker and number must stay readable)
        const free = t => { const c = FS?.provinces?.get?.(`${t.p},${t.q}`)?.province?.camp; return !(c && c.state === 1 && c.tile === t.tile) && buildable(t); };
        const b = !varietyOff && setPathLayer('variety', pathVarietyFromGoal(g, { taken: base, buildable: free, coast }));
        if (a || b) invalidate?.('map');
      }
    } catch { /* the world is not made yet (or is reloading): the next tick */ } finally { busy = false; }
  };
  // (the goal card's pins for a great-work site and the marker stand on the tile's centre, over the new art: they are
  //  lifted while the art is on — a style of this file's own, goalhud.mjs untouched)
  const doc = globalThis.document;
  if (doc?.head && !doc.getElementById('pt-lift')) {
    const st = doc.createElement('style');
    st.id = 'pt-lift';
    st.textContent = '.demo-castle.demo-site,.demo-castle.demo-marker{margin-top:-24px}';
    doc.head.append(st);
  }
  const id = setInterval(tick, every);
  tick();
  return () => clearInterval(id);
}
