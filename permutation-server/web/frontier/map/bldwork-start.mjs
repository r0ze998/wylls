// (bldwork-live-anim; owner r0ze 2026-12-14 19:28 「農場とか作ってもタイルに表示されないので、表示されるようにして動いている
// 様子が欲しい。」) The live Frontier page's start of the buildings at work (map/bldwork.mjs: hands, carts, turning sails,
// smoke, lamps on the viewer's own building tiles). VISUAL ONLY — it reads the board record's own plots (the list
// map/sprites.mjs draws the buildings from), its village tile, the chain clock, the selected tile and where the hosts
// were drawn. A chain world's record has no plots (Build names an item, not a place): there the work
// shows on the worked land the map itself draws for those buildings (map/landuse.mjs through the map's art) and beside
// the village. It writes nothing. The painter's module is ASKED FOR here, once the map is up (never first-load script:
// this file is a few hundred bytes and imports the switch list alone). On by default; ?bldwork=off / ?tiles=off: none.
// The walletless demo starts its own from its lazy chunk (demo/src/page-app.mjs), so not from here.
//   startBuildingWork({FS, fx, search?, load?, G?}) → null (off, no page, the demo) | Promise<handle | null>
//   `G.__wyllsBldWork`: the handle ({off(), stats(), enable(on)}) — the probe reads its per-frame figures.
import { tileSwitchOff } from './tileswitch.mjs';

export function startBuildingWork({ FS, fx, G = globalThis, search = G.location?.search ?? '', load = () => import('./bldwork.mjs') } = {}) {
  if (!G.document || G.__wyllsDemo || !FS || !fx || tileSwitchOff('bldwork', search)) return null;
  // (the viewer's own village at work — none on a view that shows every nation's land)
  const rec = () => { const sv = FS.survey; return sv && !sv.showAll ? sv.board?.work ?? null : null; };
  return load().then(({ installBuildingWork }) => (G.__wyllsBldWork = installBuildingWork(fx, {
    plots: () => rec()?.plots ?? null,
    village: rec,
    lands: () => { const art = G.__wyllsMap?.art; return rec() && art?.luBy && art.luBuilt ? { lands: [...art.luBy.values()].flatMap(e => e.list), built: art.luBuilt } : null; },
    now: () => Number(FS.survey?.chainNow?.() ?? 0),
    selected: () => (Number.isInteger(FS.selected?.idx) && FS.selected.kind !== 'province' ? FS.selected : null),
    tokens: () => G.__wyllsMap?.art?.tokens ?? null,
  })), () => null /* no module: the buildings stand still */);
}
