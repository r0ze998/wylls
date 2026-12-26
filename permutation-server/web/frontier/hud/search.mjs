// Map search (UI plan C5; Civ VI's map search, missed in Civ VII): one box
// that finds a province by its coordinates ("3,0", "州 3,0"), a faction's
// lands by its name, and a lord by name (the roster's derived names, in
// both languages). Results are buttons that move the map there.
import { html } from '../../util.mjs';
import { L, lang } from '../../lang.mjs';
import { factionName } from '../fi18n.mjs';
import { provincePixel } from '../map/layers.mjs';
import { identityOf, displayName, placeName } from '../people/identity.mjs';
import { majority } from './minimap.mjs';

export const SEARCH_MAX = 8;
const norm = s => String(s ?? '').normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim();

/**
 * The results for a query: `[{kind, text, p, q, tile?}]`. `recs` the
 * overview records by "P,Q"; `roster` the roster store (entries()).
 */
export function searchMap(query, { recs = new Map(), roster = null, sitesOf = () => null, pins = [], survey = null, pinName = x => L`州 ${x.p},${x.q}` } = {}) {
  const q = norm(query);
  if (!q) return [];
  const out = [];
  // with a survey (map/survey.mjs, the play page): a nation's lands and a lord are found where the viewer has
  // surveyed their villages; a province is found by its coordinates wherever it is (the chart is everyone's)
  const limited = !!survey && !survey.showAll;
  const seenSite = (p, q2, site) => { if (!limited) return true; const tile = sitesOf(p, q2)?.[site]; return Number.isInteger(tile) && survey.levelOf(p, q2, tile) >= 2; };
  const holds = (r, f) => (limited ? r.owners.some((o, j) => o === f && r.sites[j] === 1 && seenSite(r.p, r.q, j)) : majority(r) === f);
  // "ピン" / "pin": the viewer's pins (hud/pins.mjs)
  if (/^(?:\u30d4\u30f3|pins?)$/u.test(q)) for (const x of pins) out.push({ kind: 'pin', text: pinName(x), p: x.p, q: x.q, ...(x.tile === null ? {} : { tile: x.tile }) });
  const m = /^(?:\u5dde|province)?\s*(-?\d+)\s*[,\uff0c\u3001 ]\s*(-?\d+)$/u.exec(q);   // 州 3,0 / province 3,0 / 3、0
  if (m) {
    const p = Number(m[1]), qq = Number(m[2]);
    if (recs.has(`${p},${qq}`) || (p === 0 && qq === 0)) out.push({ kind: 'province', text: L`州 ${p},${qq}`, p, q: qq });
  }
  for (let f = 0; f < 6; f++) {
    if (!norm(factionName(f)).includes(q)) continue;
    // the heart of its lands: the weighted centre of the provinces it holds most of
    let x = 0, y = 0, w = 0, best = null;
    for (const r of recs.values()) if (holds(r, f)) { const c = provincePixel(r.p, r.q); x += c.x; y += c.y; w++; best = best ?? r; }
    if (!w) continue;
    let near = best, d0 = Infinity;
    for (const r of recs.values()) if (holds(r, f)) { const c = provincePixel(r.p, r.q); const d = (c.x - x / w) ** 2 + (c.y - y / w) ** 2; if (d < d0) { d0 = d; near = r; } }
    out.push({ kind: 'faction', text: L`${factionName(f)}の土地`, p: near.p, q: near.q });
  }
  if (roster && q.length >= 2) for (const e of roster.entries()) {
    if (out.length >= SEARCH_MAX) break;
    const id = identityOf(e.tag);
    const names = [displayName(id, { full: true, language: 'en' }), displayName(id, { full: true, language: 'ja' })].map(norm);
    if (!names.some(n => n.includes(q)) || !seenSite(e.p, e.q, e.site)) continue;
    // (the fog of war of a local test world, map/fog.mjs — verify-pr93: `recs` are the fogged copies; the roster is live,
    //  so a lord is found only where the site's tile is in sight now or the copy still shows the viewer's nation there)
    const fr = recs.get(`${e.p},${e.q}`);
    if (fr?.fog && !(fr.fog === 'sight' && Number.isInteger(sitesOf(e.p, e.q)?.[e.site]) && survey?.levelOf?.(e.p, e.q, sitesOf(e.p, e.q)[e.site]) === 3)) continue;
    const tile = sitesOf(e.p, e.q)?.[e.site];
    out.push({ kind: 'lord', text: L`${displayName(id, { full: true })}（${placeName(e.p, e.q, e.site)[lang() === 'en' ? 'en' : 'ja']}）`, p: e.p, q: e.q, tile: Number.isInteger(tile) ? tile : undefined });
  }
  return out.slice(0, SEARCH_MAX);
}

const NARROWEST = 160;
/**
 * The room for `rows` results so that each can be read and reached: `{height, width}` in px, null for a side where
 * nothing is in the way (or where no room worth keeping is left). The phone's sheet, the desktop's left column and the
 * on-screen keyboard lie over the box's foot; a wide paper (the practice battle, a report) lies over its right end.
 */
function roomFor(rows, win) {
  const doc = win.document, field = doc.getElementById('map-search-q')?.getBoundingClientRect?.();
  if (!field?.height) return { height: null, width: null };
  const vv = win.visualViewport, row = field.height + 2;   // (a result is as tall as the field, 2 px apart)
  let end = vv ? vv.offsetTop + vv.height : win.innerHeight, right = field.right;
  for (const id of ['panel', 'rail', 'hand', 'hand-pop']) {
    const e = doc.getElementById(id), r = e?.getBoundingClientRect?.();
    if (!r?.height || e.checkVisibility?.({ checkVisibilityCSS: true }) === false) continue;
    if (r.top <= field.bottom || r.left >= field.right || r.right <= field.left) continue;
    if (r.left >= field.left + NARROWEST) right = Math.min(right, r.left - 4); else end = Math.min(end, r.top);
  }
  const room = Math.floor(end - field.bottom - 8);
  const width = right < field.right ? Math.floor(right - field.left) : null;
  if (!(room >= 2 * row) || rows * (row + 12) + 8 <= room) return { height: null, width };   // (+12: a long name takes two lines)
  // (too many to show: half a row is left in sight at the foot, which says that there are more below)
  return { height: rows * row + 8 > room ? Math.floor(5 + (Math.floor((room - 5) / row - 0.5) + 0.5) * row) : room, width };
}
let watch = null, shown = 0;
/**
 * Fit the results' box: as its results are drawn, and again when the sheet or the column changes its size under them.
 * Set through the element: the live page's CSP (style-src 'self') takes no style attribute.
 */
function fitBox(rows, win = globalThis) {
  const el = win.document?.getElementById?.('map-search-results');
  if (!el?.style) return;
  shown = rows;
  if (!watch && win.ResizeObserver) {
    watch = new win.ResizeObserver(() => { if (el.childElementCount) fitBox(shown, win); });
    for (const id of ['panel', 'rail']) { const e = win.document.getElementById(id); if (e) watch.observe(e); }
  }
  const { height, width } = roomFor(rows, win);
  el.style.contain = 'inline-size';          // a long line wraps in the box (it widened it, and a desktop's search key gave way to 22 px)
  el.style.wordBreak = 'auto-phrase';        // Japanese breaks between phrases, not inside a word
  el.style.maxWidth = width === null ? '' : `${width}px`;
  el.style.maxHeight = height === null ? '' : `${height}px`;
  el.style.overflowY = height === null ? '' : 'auto';
  el.style.overscrollBehavior = height === null ? '' : 'contain';
}

export function renderResults(list, query) {
  if (!norm(query)) return '';
  fitBox(list.length);
  const box = globalThis.document?.getElementById?.('map-search-results'); if (box) box.scrollTop = 0;   // (new results are read from the first)
  // (an empty answer says what the box can find: the field's own hint is gone once something is typed)
  if (!list.length) return html`<p class="search-none"><strong>${L`見つかりません`}</strong><span class="search-hint">${L`州の座標（例：4,0）、見えている村の国の名前、領主の名前で探せます`}</span></p>`;
  return html`<ul class="search-list">${list.map((x, i) => html`<li><button type="button" class="search-hit search-${x.kind}" data-act="search-go" data-i="${i}">${x.text}</button></li>`)}</ul>`;
}
export { lang };
