// multitile-bld (owner r0ze 2026-12-09 10:06–10:08 「マス目を何個か使う建物も欲しいかも」 → 見た目だけ): the headline
// buildings of the win paths drawn as one large sprite over 2–3 hexes on the demo's map (map/bigbld.mjs). VISUAL ONLY:
// it hands the painter (map/sprites.mjs setBigBuildings, the page's own setter) a planner; nothing of the world's state,
// a rule, a number or the record is read or written here. Started from the lazy chunk (pathfx-lazy.mjs; page-app.mjs):
// not part of the first-load budget (demo/check.mjs).
// DEFAULT OFF (the tile-feature rule): only ?bigbld=on (or 1) in the address installs it; ?tiles=off / ?bigbld=off win.
import { createBigBuildings } from '../../../permutation-server/web/frontier/map/bigbld.mjs';
import { tileSwitchOff } from '../../../permutation-server/web/frontier/map/tileswitch.mjs';
import { setPathLayer } from '../../../permutation-server/web/frontier/map/pathtiles.mjs';

/** Is the switch on in the address `search` (default: the page's)? On only with ?bigbld=on|1, never with ?tiles=off. */
export function bigBldOn(search = globalThis.location?.search ?? '') {
  let v = null;
  try { v = new URLSearchParams(search).get('bigbld'); } catch { return false; }
  return (v === 'on' || v === '1') && !tileSwitchOff('bigbld', search);
}

/** Start: `set` the painter's setter (sprites.mjs setBigBuildings), `FS` the page's state (the selected tile). Returns stop. */
export function startBigBuildings({ set = null, FS = null } = {}) {
  const check = /[?&]bigbldcheck=1(&|$)/.test(globalThis.location?.search ?? '');
  // (switch off: nothing is installed — with ?bigbldcheck=1 only the checks' staging, so the "before" shows the same art)
  if (!bigBldOn() || typeof set !== 'function') {
    if (check) globalThis.__wyllsBigBld = Object.freeze({ on: false, last: () => [], stage: (list) => setPathLayer('bigbld-check', list) });
    return () => {};
  }
  const base = createBigBuildings();
  // (the selection fades the sprite like a host does: a tap stores no kind — verify-pr609, as tileprops-hud.mjs reads it)
  // (the checks read the last frame's plan: which hexes each building covers, faded or not — bigbld-check.mjs)
  let last = [];
  const plan = (tiles, opts) => {
    const out = base.plan(tiles, opts);
    last = [...out.values()].filter(e => e.role === 'anchor').map(e => ({ id: e.id, sprite: e.sprite, shape: e.shape, fade: e.fade, foot: e.foot.map(u => ({ p: u.p, q: u.pq, tile: u.idx, name: u.name })) }));
    return out;
  };
  const big = Object.freeze({ ...base, plan, selected: () => (Number.isInteger(FS?.selected?.idx) && FS.selected.kind !== 'province' ? FS.selected : null) });
  set(big);
  // (for the checks: __wyllsDemo is frozen. `stage(list)` — only with ?bigbldcheck=1 — puts path art ids on tiles in a
  //  layer of its own, so a still can show a building the demo reaches only late; it is the map's art, never the world)
  globalThis.__wyllsBigBld = Object.freeze({ on: true, version: big.version, last: () => last, stage: check ? (list) => setPathLayer('bigbld-check', list) : undefined });
  return () => { set(null); last = []; globalThis.__wyllsBigBld = { on: false }; };
}
