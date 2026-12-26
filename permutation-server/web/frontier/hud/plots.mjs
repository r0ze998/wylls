// Buildings on tiles, the page's side (walletless demo, bld-impl-1; owner r0ze 2026-12-05 12:37; rule: fplots.mjs).
// A sample world whose record says `sample.plots` (screens/liveworld.mjs option `plots`) puts every building on a
// tile: its /h/me record carries `demoPlots` = {village, plots, options: {item: [tile, …] best first}}, judged by
// the world with fplots.mjs. This module only reads that record and says it in words; the rule is never re-decided
// on the page. Devnet and local play have no such record: nothing here is shown there (Q-BLD-12).
import { L, fmtNum } from '../../lang.mjs';
import { html } from '../../util.mjs';
import { BUILDINGS, RESOURCES } from '../fi18n.mjs';
import { BUILD_ITEMS, storeExactAt } from '../fland.mjs';
import { RESOURCE_ORDER } from '../resources.mjs';
import { BELL_SECS, turnTermsOn, rateShown } from '../clock.mjs';
import { tileHex } from '../fgeo.mjs';
import { TERRAIN_TEXT } from './place.mjs';
import { isPlotItem, plotYield, plotBestWhy } from '../fplots.mjs';

/** Whether the page plays buildings on tiles now: a sample world that says so, and its record read. */
export const plotsOn = FS => FS?.sample?.plots === true && FS?.plots?.v === 1;
/** The tiles `item` may go on now, best first (the world's own list), or []. */
export const plotOptions = (FS, item) => (plotsOn(FS) && isPlotItem(item) ? FS.plots.options?.[item] ?? [] : []);
/**
 * (fix-smallstart-adjacent-build, owner r0ze 2026-12-12 19:00) Whether tile `o` of the world's list is a free tile next to
 * the village's land (fplots.mjs plotLand `edge`, small start only): building there makes it the village's land.
 */
export const plotNewLand = o => o?.land === 'edge';
/** The tiles of the list for `item` that are new land (`plotNewLand`): the ones the map lights as "build here to claim". */
export const plotNewLandTiles = (FS, item) => plotOptions(FS, item).filter(plotNewLand);
/** The few words the map's tag, the lens's row and the live line add to a new-land tile. */
export const plotNewLandWords = () => L`新しい土地：建てるとこのマスが村の土地になります`;
/** The plots that stand (and are under way) of the viewer's village. */
export const plotsNow = FS => (plotsOn(FS) ? FS.plots.plots ?? [] : []);
export const buildingName = item => BUILDINGS[BUILD_ITEMS[item]?.resource] ?? '';
const TERRAIN_ID = Object.freeze(['Grassland', 'Plains', 'Forest', 'Hills', 'Mountain', 'Water']);
export const plotTerrainName = t => TERRAIN_TEXT[TERRAIN_ID[t]]?.() ?? '';
export const plotResourceName = r => (r === 1 ? L`小麦` : r === 2 ? L`鉄` : r === 3 ? L`馬` : '');
/** What one copy on tile `o` produces an hour (the building's own + the tile's bonus). */
export const plotPerHour = (item, o) => (BUILD_ITEMS[item]?.perHour ?? 0) + (Number(o?.bonus) || 0);
// (war-per-turn-rates, owner Q-LPT-8 (a), r0ze 2026-12-17 09:27: the War says a tile's yield per turn — clock.mjs rateShown,
//  ÷ 6 to one decimal, Q-PTR-1 ★ — "Best tile: Plains (Wheat) +2.8/turn", the breakdown's parts each so; elsewhere by the hour)
/** A yield figure as the page says it: "17" by the hour, "2.8" per turn in the War. */
const rateNum = n => fmtNum(rateShown(n));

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
  const parts = Object.entries(o?.lift ?? {}).filter(([, n]) => n > 0).map(([r, n]) => (turnTermsOn() ? L`${RESOURCES[r] ?? r} +${rateNum(n)}/ターン` : L`${RESOURCES[r] ?? r} +${fmtNum(n)}/時`));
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

/**
 * (bld-impl-3, owner Q-BLD3-3 (a), r0ze 2026-12-06 09:15) Where one copy's number on tile `o` comes from, from the world's
 * `parts` ({terrain, resource, adjacency}, fplots.mjs plotBonusParts): "12 + 3 grassland + 3 wheat" / 「12＋草原3＋小麦3」.
 * '' when the tile adds nothing (the number is the building's own) or the record carries no parts.
 */
export const plotBreakdown = (item, o) => breakdownBits(item, o).join('');
/** The breakdown's pieces: the building's own number, then one for each thing the tile adds; [] when it adds nothing. */
function breakdownBits(item, o) {
  const b = o?.parts, base = BUILD_ITEMS[item]?.perHour;
  if (!b || !Number.isFinite(base)) return [];
  // (water-rules W1/W3: `water` — a lake beside the tile, only in a world that plays the water rules)
  const t = Number(b.terrain) || 0, r = Number(b.resource) || 0, a = Number(b.adjacency) || 0, w = Number(b.water) || 0;
  if (!t && !r && !a && !w) return [];
  // (names in lower case: English reads "3 grassland"; Japanese has no case and is left as it is)
  const bits = [rateNum(base)];
  if (t) bits.push(L`＋${plotTerrainName(o.terrain).toLowerCase()}${rateNum(t)}`);
  if (r) bits.push(L`＋${plotResourceName(o.resource).toLowerCase()}${rateNum(r)}`);
  if (a) bits.push(L`＋となり${rateNum(a)}`);
  if (w) bits.push(L`＋湖${rateNum(w)}`);
  return bits;
}
/** The breakdown in parentheses after a number (" (12 + 3 grassland)" / 「（12＋草原3）」), or ''. */
const breakdownTail = (item, o) => { const s = plotBreakdown(item, o); return s ? L`（${s}）` : ''; };
/** (bld-impl-3, owner Q-BLD3-2 (b)) The one line under the tile list: the press builds, and the building stays there. */
export const plotPermanentText = () => L`建てたあとは動かせません。`;

/**
 * (p3-plots-phone-readability-1225) A Japanese rate's unit stays on the line of its number: 「+3.3/」 ended one line of the
 * Village card (and of the "started" notice) and 「ターン」 began the next. U+2060 after the slash: no width, no break, not read out;
 * and between the unit's letters, for Safari, which ends a line after any of them. (An English rate: frontier.css, `line-break`.)
 * Only for a text that is drawn: a key's spoken label and its title take `plotBestLine` as it is.
 */
export const unitKept = s => s.replace(/\/([\p{sc=Han}\p{sc=Kana}\u30fc]+)/u, (_, unit) => `/${[...unit].map(c => `\u2060${c}`).join('')}`);
/** (p3-plots-phone-readability-1225) Whether the page is laid out for a phone held upright (frontier.css, the same width). */
const narrow = () => !!globalThis.matchMedia?.('(max-width: 759px)').matches;

/** The lens's tag over the lit tiles (a function: asked at every paint, in the page's language of that moment). */
export const plotPickLabel = item => () => L`${buildingName(item)}を建てるマスを選ぶ`;

/** One tile of the lens, said in full (the live line while the keyboard steps; the tile's own name on the map). */
export function plotTileWords(FS, item, o) {
  const list = plotOptions(FS, item), i = list.findIndex(x => x.p === o.p && x.q === o.q && x.tile === o.tile);
  const where = plotDirection(FS.plots?.village, o), res = plotResourceName(o.resource);
  const ground = res ? L`${plotTerrainName(o.terrain)}（${res}）` : plotTerrainName(o.terrain);
  const rate = (turnTermsOn() ? L`${RESOURCES[BUILD_ITEMS[item].resource]} +${rateNum(plotPerHour(item, o))}/ターン` : L`${RESOURCES[BUILD_ITEMS[item].resource]} +${fmtNum(plotPerHour(item, o))}/時`) + breakdownTail(item, o);
  const lvl = o.stack ? L`、${fmtNum(o.level)}段目` : '';
  const best = i === 0 ? (plotBestWhy(list) === 'nearest' ? L`。いちばん良いマス：いちばん近い` : L`。いちばん良いマス`) : '';
  const fresh = plotNewLand(o) ? L`。${plotNewLandWords()}` : '';
  return L`マス ${fmtNum(i + 1)}/${fmtNum(list.length)}：${ground}、${where}。ここに${buildingName(item)}：${rate}${plotLiftWords(o)}${lvl}${best}` + fresh;
}
/**
 * (bld-impl-3) The same tile in a few words for the map's one-line tag at the tile ("Grassland (Wheat) · Food +18 · Best"):
 * the full sentence (plotTileWords, with the breakdown) ran off both edges of a phone held upright. The live line and the
 * list's rows keep the full words.
 */
export function plotTileTag(FS, item, o) {
  const list = plotOptions(FS, item), best = list.length && list[0].p === o.p && list[0].q === o.q && list[0].tile === o.tile;
  const ground = o.resource ? L`${plotTerrainName(o.terrain)}（${plotResourceName(o.resource)}）` : plotTerrainName(o.terrain);
  const rate = `${RESOURCES[BUILD_ITEMS[item].resource]} +${rateNum(plotPerHour(item, o))}`;
  const tag = best ? L`${ground} · ${rate} · いちばん良い` : `${ground} · ${rate}`;
  return plotNewLand(o) ? `${tag} · ${L`新しい土地`}` : tag;
}
/** The words once a copy is ordered on a tile. */
export const plotPlacedWords = (item, o) => {
  // (bld-impl-3, Q-BLD3-3 (a): with the number's breakdown when the tile adds to it)
  const sum = plotBreakdown(item, o), res = RESOURCES[BUILD_ITEMS[item].resource], n = rateNum(plotPerHour(item, o));
  // (fix-smallstart-adjacent-build: a building on a free tile next to the land took that tile)
  if (plotNewLand(o)) return `${plotPlacedWords(item, { ...o, land: 'claim' })}${L`。このマスが村の土地になりました`}`;
  if (turnTermsOn()) {
    return unitKept(sum ? L`${buildingName(item)}を${plotTerrainName(o.terrain)}のマスに建て始めました（${res} +${n}/ターン＝${sum}）`
      : L`${buildingName(item)}を${plotTerrainName(o.terrain)}のマスに建て始めました（${res} +${n}/ターン）`);
  }
  return unitKept(sum ? L`${buildingName(item)}を${plotTerrainName(o.terrain)}のマスに建て始めました（${res} +${n}/時＝${sum}）`
    : L`${buildingName(item)}を${plotTerrainName(o.terrain)}のマスに建て始めました（${res} +${n}/時）`);
};
/**
 * The build card's line for a building: where the next copy would go at best, and what it gives there (fix-lp66b, owner
 * Q-LP66-1 (a): shown on the Village card's row; Q-LP66-3 (a): "nearest" when the next tile yields the same).
 */
export function plotBestLine(FS, item) {
  const list = plotOptions(FS, item), o = list[0];
  if (!o) return L`空いているマスがありません`;
  const ground = o.resource ? L`${plotTerrainName(o.terrain)}（${plotResourceName(o.resource)}）` : plotTerrainName(o.terrain);
  if (turnTermsOn()) {
    return plotBestWhy(list) === 'nearest' ? L`いちばん良いマス（いちばん近い）：${ground} +${rateNum(plotPerHour(item, o))}/ターン`
      : L`いちばん良いマス：${ground} +${rateNum(plotPerHour(item, o))}/ターン`;
  }
  return plotBestWhy(list) === 'nearest' ? L`いちばん良いマス（いちばん近い）：${ground} +${fmtNum(plotPerHour(item, o))}/時`
    : L`いちばん良いマス：${ground} +${fmtNum(plotPerHour(item, o))}/時`;
}
/**
 * (bld-impl-3, owner Q-BLD3-1 (a)) The same in a few words for the hand's build fan, whose tokens are narrow: "Best:
 * Grassland +15" / "No free tile". The fan's token names the resource already.
 */
export function plotBestShort(FS, item) {
  // (one line in a 116 px token: the terrain and the number only — the resource and "nearest" made it two lines and the
  //  fan's tokens overlapped; the token's spoken label and title carry plotBestLine in full)
  const o = plotOptions(FS, item)[0];
  if (!o) return L`空きマスなし`;
  return L`最良：${plotTerrainName(o.terrain)} +${rateNum(plotPerHour(item, o))}`;
}
/** (fix-lp66b, Q-LP66-1 (a)) Whether `item` stands on a tile in this world and none is free for it now. */
export const plotNoTile = (FS, item) => plotsOn(FS) && isPlotItem(item) && plotOptions(FS, item).length === 0;
/** Why the world refused a tile (fplots.mjs plotJudge codes), in words. */
export function plotRefusalText(code, item = null, small = false) {
  const name = item === null ? L`建物` : buildingName(item);
  switch (code) {
    // (fix-smallstart-adjacent-build: under small start — `small` — the free tiles next to the land are land to build on too)
    case 'NotYourLand': return small ? L`建てられるのは、自分の土地と、そのとなりの空きマスだけです` : L`建てられるのは、村の土地と、村から 3 マス以内の自分のマスだけです`;
    case 'EdgeUpkeep': return L`土地の維持費が払えていないあいだは、となりの空きマスに建てて土地を増やせません`;
    case 'PlotBlocked': return L`ほかの村の場所や野営地、旗の城には建てられません`;
    case 'PlotTerrain': return L`水のマスには建てられません。山に建てられるのは鉱山だけです`;
    case 'PlotTaken': return L`このマスには別の建物があります。1 マスに建てられるのは 1 種類だけです`;
    case 'PlotFull': return L`このマスの${name}は 3 段目です。次は別のマスに建てます`;
    case 'NoPlot': return L`${name}を建てられる空いたマスがありません。昇格するか、近くのマスを取りましょう`;
    default: return L`このマスには建てられません`;
  }
}
/**
 * A tap outside the lit set while a tile is picked for a building. (p3-plots-phone-readability-1225) The map writes it on one
 * line: at 390 px the Japanese one is wider than the screen and lost its beginning. A phone has no Esc key, and "Cancel"
 * stands under the map there: the words about the key are left out.
 */
export const plotMissText = item => { const s = L`光っているマスを押すと、そこに${buildingName(item)}を建てます（Esc でやめます）`; return narrow() ? s.replace(/\s*\p{Ps}Esc[^\p{Pe}]*\p{Pe}/u, '') : s; };

/**
 * The card that stands with the lens (the hand's build card, while a tile is picked — app.mjs startBuildPick): every lit
 * tile as a row, best first, with what it gives, and Cancel. A tap on a row builds there, as a tap on the tile does; on a
 * phone the rows are easier to hit than the hexes, and a sighted player reads each tile's yield here (the map shows it
 * for the tile the cursor is on). Rows are buttons: Tab reaches them, and the screen reader names each in full.
 * (p3-plots-phone-readability-1225) On a phone a row's own children turn to a next line, each of them whole (frontier.css): the
 * number, its breakdown and each neighbour it lifts are children of their own. As one child they ran out of the row and
 * were cut ("Ore +1.7 (1 + 0.3 mountain + 0.3 iron) (ne").
 */
export function plotPickCard(FS) {
  const item = FS.buildPick?.item;
  const list = plotOptions(FS, item);
  if (!Number.isInteger(item)) return '';
  const res = RESOURCES[BUILD_ITEMS[item].resource], near = plotBestWhy(list) === 'nearest';
  // ("(2 + 0.5 grassland + 0.5 wheat + 0.3 lake)" reaches the edge of a phone's row: a breakdown that long gives its last part a line of its own)
  const sum = o => { const s = breakdownTail(item, o), at = s.length > 40 && narrow() ? s.lastIndexOf(breakdownBits(item, o).at(-1)) : 0; return at > 0 ? html`${s.slice(0, at)}<br>${s.slice(at)}` : s; };
  const lift = o => plotLiftWords(o).split(' · ').filter(Boolean).map((s, k) => html`<strong class="plot-lift">${k ? `· ${s}` : s}</strong>`);
  const row = (o, i) => {
    const ground = o.resource ? L`${plotTerrainName(o.terrain)}（${plotResourceName(o.resource)}）` : plotTerrainName(o.terrain);
    return html`<li><button type="button" class="btn small plot-row${i === 0 ? ' best' : ''}" data-act="plot-here" data-item="${item}" data-plot="${o.p},${o.q},${o.tile}" aria-label="${plotTileWords(FS, item, o)}">
      <span class="plot-where">${plotDirection(FS.plots?.village, o)}</span><span class="plot-ground">${ground}${o.stack ? L`、${fmtNum(o.level)}段目` : ''}</span>${plotNewLand(o) ? html`<span class="plot-new">${L`新しい土地`}</span>` : ''}
      <strong class="plot-rate">${res} +${rateNum(plotPerHour(item, o))}</strong>${plotBreakdown(item, o) ? html`<span class="plot-sum">${sum(o)}</span>` : ''}${lift(o)}${i === 0 ? html`<span class="plot-best">${near ? L`いちばん良い：いちばん近い` : L`いちばん良い`}</span>` : ''}</button></li>`;
  };
  return html`<div class="pop-head"><strong class="pop-title">${plotPickLabel(item)()}</strong><span class="pop-sub">${L`地図の光っているマスか、下の行を押します`}</span></div>
    <ol class="plot-list" aria-label="${L`${buildingName(item)}を建てられるマス`}">${list.map(row)}</ol>
    ${list.length ? html`<p class="plot-perm">${plotPermanentText()}</p>` : ''}
    <div class="pop-foot"><button type="button" class="btn pop-quiet" data-act="plot-cancel">${L`やめる`}</button></div>`;
}

// ------------------------------------------------------------------ fix-lp67 (owner r0ze 2026-12-06 15:06, Q-LP67-2 unit, Q-LP67-3 (a))
/**
 * (fix-lp67, owner r0ze 2026-12-06 15:06, Q-LP67-2 unit) What store `index` of `holding` gained over the turn that ended
 * at chain time `t` (the `secs` before it), in whole units as the HUD's store chip shows them (hud/hud.mjs: storesAt
 * floors the same settled store, fland.mjs). The store's own accrual is read — its rate, its carried remainder, its cap —
 * so the number is what arrived, net of upkeep, not the hourly rate. When the holding was settled during that turn (an
 * order), its value before the turn is taken back from the end at the rate (the carried remainder is exact for a rate
 * that held all turn); a store that stopped at its cap counts at most what it gained since that settling.
 */
export function storeTurnGain(holding, t, index, secs = BELL_SECS) {
  const a0 = holding?.stores?.[index];
  if (!a0 || !Number.isFinite(Number(t))) return 0;
  const t1 = Math.floor(Number(t)), t0 = t1 - secs;
  const end = storeExactAt(holding, t1, index);
  if (!end) return 0;
  let before;
  if (Number(a0.t0) <= t0) before = storeExactAt(holding, t0, index)?.value ?? end.value;
  else {
    if (!(end.rate > 0)) return 0;
    const num = end.rate * secs, f0 = (((end.frac - num) % 3600) + 3600) % 3600;
    before = end.value - (f0 + num - end.frac) / 3600;
    if (end.value >= end.cap) before = Math.max(before, Number(a0.value));
  }
  return Math.max(0, Math.floor(end.value / 1000) - Math.floor(before / 1000));
}

/**
 * (fix-lp67, Q-LP67-2 unit (r0ze 15:06): "show the TURN'S REAL GAIN") Every own building tile that brought something into
 * the village's stores over the turn that ended at `now`: `[{p, q, tile, item, resource, n}]`, `n` whole units. Each
 * building's part is its own output over that turn counted as a store counts it — whole units, the remainder carried
 * from turn to turn (so six turns of a "+15 an hour" Farm say 3, 2, 3, 2, 3, 2) — and all of a resource's buildings
 * together never say more than that store really gained over the turn (storeTurnGain: a full store, upkeep or a
 * dormant village's halved production); when they would, the store's gain is shared out by their rates, largest
 * remainders first. A building with nothing this turn shows nothing. Without the village's stores (a test's bare
 * record) the buildings' own output alone.
 */
export function plotTurnGains(FS, now, secs = BELL_SECS) {
  const t1 = Math.floor(Number(now)), t0 = t1 - secs;
  if (!Number.isFinite(t1)) return [];
  const chips = plotYieldChips(FS, now);
  if (!chips.length) return [];
  const v = FS.plots?.village;
  const h = v ? (FS.holdings ?? []).find(x => x && x.p === v.p && x.q === v.q && Array.isArray(x.stores) && x.stores.length) ?? null : null;
  const out = [];
  for (const res of [...new Set(chips.map(c => c.resource))]) {
    const mine = chips.filter(c => c.resource === res), idx = RESOURCE_ORDER.indexOf(res);
    const own = mine.map(c => Math.floor(c.n * t1 / 3600) - Math.floor(c.n * t0 / 3600));
    let n = own;
    if (h && idx >= 0 && h.stores[idx]) {
      const gain = storeTurnGain(h, t1, idx, secs), sum = own.reduce((a, b) => a + b, 0);
      if (sum > gain) {
        const rate = mine.reduce((a, c) => a + c.n, 0), parts = mine.map(c => (gain * c.n) / rate);
        n = parts.map(Math.floor);
        let left = gain - n.reduce((a, b) => a + b, 0);
        for (const k of parts.map((x, k) => k).sort((a, b) => (parts[b] - n[b]) - (parts[a] - n[a]) || a - b)) { if (left <= 0) break; n[k]++; left--; }
      }
    }
    mine.forEach((c, k) => { if (n[k] > 0) out.push({ ...c, n: n[k] }); });
  }
  return out;
}

/**
 * (fix-lp67, owner r0ze 2026-12-06 15:06 Q-LP67-3 (a)) The buildings another nation's village has finished, by name, in
 * building order (one name a kind, "Library ×2" for more than one copy), from the sample world's plot record
 * (`FS.plots.others`); [] when it has none or the page has no record. Whether the village is in sight is the caller's.
 */
export function rivalBuildingNames(FS, { p, q, site } = {}, now = FS?.chain?.now?.() ?? null) {
  const v = (plotsOn(FS) ? FS.plots.others ?? [] : []).find(x => x && x.p === p && x.q === q && x.site === site);
  if (!v) return [];
  const t = Number.isFinite(Number(now)) ? Number(now) : Infinity, by = new Map();
  for (const x of v.plots ?? []) { const n = (x.copies ?? []).filter(d => Number(d) <= t).length; if (n > 0 && isPlotItem(x.item)) by.set(x.item, (by.get(x.item) ?? 0) + n); }
  return [...by.entries()].sort((a, b) => a[0] - b[0]).map(([item, n]) => (n > 1 ? L`${buildingName(item)} ×${fmtNum(n)}` : buildingName(item)));
}
/** (fix-lp67) The rival village card's line: 「建物：図書館、石切り場」 / "Buildings: Library, Quarry", or '' with none. */
export const rivalBuildingsLine = names => (names?.length ? L`建物：${names.join(L`、`)}` : '');
