// Buildings on tiles, the page's side (walletless demo, bld-impl-1; owner r0ze 2026-12-05 12:37; rule: fplots.mjs).
// A sample world whose record says `sample.plots` (screens/liveworld.mjs option `plots`) puts every building on a
// tile: its /h/me record carries `demoPlots` = {village, plots, options: {item: [tile, …] best first}}, judged by
// the world with fplots.mjs. This module only reads that record and says it in words; the rule is never re-decided
// on the page. Devnet and local play have no such record: nothing here is shown there (Q-BLD-12).
import { L, fmtNum } from '../../lang.mjs';
import { html } from '../../util.mjs';
import { BUILDINGS, RESOURCES } from '../fi18n.mjs';
import { BUILD_ITEMS } from '../fland.mjs';
import { tileHex } from '../fgeo.mjs';
import { TERRAIN_TEXT } from './place.mjs';
import { isPlotItem, plotYield, plotBestWhy } from '../fplots.mjs';

/** Whether the page plays buildings on tiles now: a sample world that says so, and its record read. */
export const plotsOn = FS => FS?.sample?.plots === true && FS?.plots?.v === 1;
/** The tiles `item` may go on now, best first (the world's own list), or []. */
export const plotOptions = (FS, item) => (plotsOn(FS) && isPlotItem(item) ? FS.plots.options?.[item] ?? [] : []);
/** The plots that stand (and are under way) of the viewer's village. */
export const plotsNow = FS => (plotsOn(FS) ? FS.plots.plots ?? [] : []);
export const buildingName = item => BUILDINGS[BUILD_ITEMS[item]?.resource] ?? '';
const TERRAIN_ID = Object.freeze(['Grassland', 'Plains', 'Forest', 'Hills', 'Mountain', 'Water']);
export const plotTerrainName = t => TERRAIN_TEXT[TERRAIN_ID[t]]?.() ?? '';
export const plotResourceName = r => (r === 1 ? L`小麦` : r === 2 ? L`鉄` : r === 3 ? L`馬` : '');
/** What one copy on tile `o` produces an hour (the building's own + the tile's bonus). */
export const plotPerHour = (item, o) => (BUILD_ITEMS[item]?.perHour ?? 0) + (Number(o?.bonus) || 0);

const DIRS = Object.freeze([() => L`村の東`, () => L`村の南東`, () => L`村の南`, () => L`村の南西`, () => L`村の西`, () => L`村の北西`, () => L`村の北`, () => L`村の北東`]);
/** Which way a tile lies from the village, in words ("north-east of the village"; the board's own projection: pointy-top hexes, north up). */
export function plotDirection(village, o) {
  const a = village && tileHex(village.p, village.q, village.tile), b = o && tileHex(o.p, o.q, o.tile);
  if (!a || !b) return '';
  const x = Math.sqrt(3) * ((b.q - a.q) + (b.r - a.r) / 2), y = 1.5 * (b.r - a.r);
  if (!x && !y) return L`村の中`;   // (Q-BLD-I4 (c): the village's own tile)
  const k = Math.round(((Math.atan2(y, x) * 180) / Math.PI + 360) % 360 / 45) % 8;
  return DIRS[k]();
}

/**
 * (slice 2, Q-BLD-6) What a copy on tile `o` adds to the Mints/Libraries beside it (the world's `lift`: `{Gold, Science}`
 * units an hour), in words, or ''.
 */
export function plotLiftWords(o) {
  const parts = Object.entries(o?.lift ?? {}).filter(([, n]) => n > 0).map(([r, n]) => L`${RESOURCES[r] ?? r} +${fmtNum(n)}/時`);
  return parts.length ? L`（となりの建物に ${parts.join(' · ')}）` : '';
}

/**
 * (slice 2, Q-BLD-9: the turn floater) Every own plot that yields now — at least one copy done at `now` (chain seconds) —:
 * `[{p, q, tile, item, resource, n}]`, `n` its whole yield an hour (each done copy's rate + the tile's bonus + its
 * adjacency, fplots.mjs plotYield). [] off the sample world's plots.
 */
export function plotYieldChips(FS, now) {
  const plots = plotsNow(FS);
  return plots.map(x => ({ p: x.p, q: x.q, tile: x.tile, item: x.item, resource: BUILD_ITEMS[x.item]?.resource ?? null, n: plotYield(x, plots, BUILD_ITEMS[x.item]?.perHour ?? 0, Number.isFinite(now) ? now : null) }))
    .filter(c => c.n > 0 && c.resource);
}

/** The lens's tag over the lit tiles (a function: asked at every paint, in the page's language of that moment). */
export const plotPickLabel = item => () => L`${buildingName(item)}を建てるマスを選ぶ`;

/** One tile of the lens, said in full (the live line while the keyboard steps; the tile's own name on the map). */
export function plotTileWords(FS, item, o) {
  const list = plotOptions(FS, item), i = list.findIndex(x => x.p === o.p && x.q === o.q && x.tile === o.tile);
  const where = plotDirection(FS.plots?.village, o), res = plotResourceName(o.resource);
  const ground = res ? L`${plotTerrainName(o.terrain)}（${res}）` : plotTerrainName(o.terrain);
  const rate = L`${RESOURCES[BUILD_ITEMS[item].resource]} +${fmtNum(plotPerHour(item, o))}/時`;
  const lvl = o.stack ? L`、${fmtNum(o.level)}段目` : '';
  const best = i === 0 ? (plotBestWhy(list) === 'nearest' ? L`。いちばん良いマス：いちばん近い` : L`。いちばん良いマス`) : '';
  return L`マス ${fmtNum(i + 1)}/${fmtNum(list.length)}：${ground}、${where}。ここに${buildingName(item)}：${rate}${plotLiftWords(o)}${lvl}${best}`;
}
/** The words once a copy is ordered on a tile. */
export const plotPlacedWords = (item, o) => L`${buildingName(item)}を${plotTerrainName(o.terrain)}のマスに建て始めました（${RESOURCES[BUILD_ITEMS[item].resource]} +${fmtNum(plotPerHour(item, o))}/時）`;
/**
 * The build card's line for a building: where the next copy would go at best, and what it gives there (fix-lp66b, owner
 * Q-LP66-1 (a): shown on the Village card's row; Q-LP66-3 (a): "nearest" when the next tile yields the same).
 */
export function plotBestLine(FS, item) {
  const list = plotOptions(FS, item), o = list[0];
  if (!o) return L`空いているマスがありません`;
  const ground = o.resource ? L`${plotTerrainName(o.terrain)}（${plotResourceName(o.resource)}）` : plotTerrainName(o.terrain);
  return plotBestWhy(list) === 'nearest' ? L`いちばん良いマス（いちばん近い）：${ground} +${fmtNum(plotPerHour(item, o))}/時`
    : L`いちばん良いマス：${ground} +${fmtNum(plotPerHour(item, o))}/時`;
}
/** (fix-lp66b, Q-LP66-1 (a)) Whether `item` stands on a tile in this world and none is free for it now. */
export const plotNoTile = (FS, item) => plotsOn(FS) && isPlotItem(item) && plotOptions(FS, item).length === 0;
/** Why the world refused a tile (fplots.mjs plotJudge codes), in words. */
export function plotRefusalText(code, item = null) {
  const name = item === null ? L`建物` : buildingName(item);
  switch (code) {
    case 'NotYourLand': return L`建てられるのは、村の土地と、村から 3 マス以内の自分のマスだけです`;
    case 'PlotBlocked': return L`ほかの村の場所や野営地、旗の城には建てられません`;
    case 'PlotTerrain': return L`水のマスには建てられません。山に建てられるのは鉱山だけです`;
    case 'PlotTaken': return L`このマスには別の建物があります。1 マスに建てられるのは 1 種類だけです`;
    case 'PlotFull': return L`このマスの${name}は 3 段目です。次は別のマスに建てます`;
    case 'NoPlot': return L`${name}を建てられる空いたマスがありません。昇格するか、近くのマスを取りましょう`;
    default: return L`このマスには建てられません`;
  }
}
/** A tap outside the lit set while a tile is picked for a building. */
export const plotMissText = item => L`光っているマスを押すと、そこに${buildingName(item)}を建てます（Esc でやめます）`;

/**
 * The card that stands with the lens (the hand's build card, while a tile is picked — app.mjs startBuildPick): every lit
 * tile as a row, best first, with what it gives, and Cancel. A tap on a row builds there, as a tap on the tile does; on a
 * phone the rows are easier to hit than the hexes, and a sighted player reads each tile's yield here (the map shows it
 * for the tile the cursor is on). Rows are buttons: Tab reaches them, and the screen reader names each in full.
 */
export function plotPickCard(FS) {
  const item = FS.buildPick?.item;
  const list = plotOptions(FS, item);
  if (!Number.isInteger(item)) return '';
  const res = RESOURCES[BUILD_ITEMS[item].resource], near = plotBestWhy(list) === 'nearest';
  const row = (o, i) => {
    const ground = o.resource ? L`${plotTerrainName(o.terrain)}（${plotResourceName(o.resource)}）` : plotTerrainName(o.terrain);
    return html`<li><button type="button" class="btn small plot-row${i === 0 ? ' best' : ''}" data-act="plot-here" data-item="${item}" data-plot="${o.p},${o.q},${o.tile}" aria-label="${plotTileWords(FS, item, o)}">
      <span class="plot-where">${plotDirection(FS.plots?.village, o)}</span><span class="plot-ground">${ground}${o.stack ? L`、${fmtNum(o.level)}段目` : ''}</span>
      <strong class="plot-rate">${res} +${fmtNum(plotPerHour(item, o))}${plotLiftWords(o)}</strong>${i === 0 ? html`<span class="plot-best">${near ? L`いちばん良い：いちばん近い` : L`いちばん良い`}</span>` : ''}</button></li>`;
  };
  return html`<div class="pop-head"><strong class="pop-title">${plotPickLabel(item)()}</strong><span class="pop-sub">${L`地図の光っているマスか、下の行を押します`}</span></div>
    <ol class="plot-list" aria-label="${L`${buildingName(item)}を建てられるマス`}">${list.map(row)}</ol>
    <div class="pop-foot"><button type="button" class="btn pop-quiet" data-act="plot-cancel">${L`やめる`}</button></div>`;
}
