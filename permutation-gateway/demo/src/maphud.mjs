// The walletless demo's PATH MAP CHANGES on the page (path-map-changes; owner r0ze 2026-12-08 07:02): the tiles each win
// path changed for good, drawn over the page's map — when the world was made with the map changes (ON by default since
// pmc-enable, owner r0ze 2026-12-08 10:07; off with `?mapchanges=0`; boot.mjs → liveworld `mapChanges`;
// screens/demomapchanges.mjs). Its own chunk of the page
// (src/page-app.mjs) like the camp markers (camphud.mjs): it reads the in-page world directly (`__wyllsDemo.world()` →
// `mapChanges()`), sends nothing and signs nothing. Placeholder marks (one small SVG a kind) until the style-A tile art of
// reports/path-map-changes-spec.md §Art exists.
//
//   learning quarter  a soft blue hex ring on each quarter tile; the Library's stage as "Lib N" (JA "図書館 N")
//   highway           a paved-stone dot on each highway tile (a lighter dot on a road tile with passages)
//   wonder            a gold dome on the finished great work's site
//   finds             a broken column (ruin; grey once excavated) and a gold nugget (vein; the owner's number)
//   trade post        a striped awning between the two nations at peace
import { FrontierMap } from '../../../permutation-server/web/frontier/map/fmap.mjs';
import { project } from '../../../permutation-server/web/map.mjs';
import { redrawLoop } from './redraw.mjs';
import { topUnderCover } from './loadcover.mjs';
import { lang } from '../../../permutation-server/web/lang.mjs';

const CSS = `
.demo-mc{position:fixed;z-index:2;pointer-events:none;transform:translate(-50%,-50%);display:flex;flex-direction:column;align-items:center;font:700 10px/1 system-ui,sans-serif}
.demo-mc svg{filter:drop-shadow(0 1px 2px rgba(0,0,0,.55))}
.demo-mc span{margin-top:1px;padding:1px 3px;border-radius:3px;background:rgba(20,28,48,.88);color:#e8f0ff;white-space:nowrap}
.demo-mc.quarter{opacity:.85}
`;

const SVG = {
  quarter: '<svg width="26" height="24" viewBox="0 0 26 24" aria-hidden="true"><path d="M7 2h12l6 10-6 10H7L1 12z" fill="rgba(90,150,255,.22)" stroke="#6fa8ff" stroke-width="1.6"/></svg>',
  library: '<svg width="22" height="22" viewBox="0 0 22 22" aria-hidden="true"><path d="M3 9 11 3l8 6z" fill="#3d6fd6" stroke="#152a5a"/><rect x="4" y="9" width="14" height="10" fill="#cfdcf7" stroke="#152a5a"/><path d="M7 11v6M11 11v6M15 11v6" stroke="#3d6fd6" stroke-width="1.6"/></svg>',
  highway: '<svg width="16" height="16" viewBox="0 0 12 12" aria-hidden="true"><circle cx="6" cy="6" r="4.5" fill="#d9c79a" stroke="#5b4a26" stroke-width="1.4"/><path d="M3 6h6" stroke="#5b4a26" stroke-width="1.2" stroke-dasharray="1.5 1.5"/></svg>',
  road: '<svg width="8" height="8" viewBox="0 0 8 8" aria-hidden="true"><circle cx="4" cy="4" r="2.5" fill="rgba(217,199,154,.75)" stroke="#5b4a26" stroke-width="1"/></svg>',
  wonder: '<svg width="28" height="26" viewBox="0 0 28 26" aria-hidden="true"><path d="M5 14a9 9 0 0 1 18 0z" fill="#f1c24b" stroke="#6b4a08" stroke-width="1.4"/><rect x="4" y="14" width="20" height="8" fill="#fbe7a6" stroke="#6b4a08" stroke-width="1.4"/><path d="M14 1v4" stroke="#6b4a08" stroke-width="1.6"/></svg>',
  ruin: '<svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true"><path d="M5 18V7l2-2 1 2v11zM12 18v-8l1.5-1.5L15 10v8z" fill="#c9b99a" stroke="#4a3d2a" stroke-width="1.2"/><path d="M3 18h14" stroke="#4a3d2a" stroke-width="1.6"/></svg>',
  ruinDone: '<svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true"><path d="M5 18v-6l2-1 1 1v6zM12 18v-4l1.5-1 1.5 1v4z" fill="#8d8d8d" stroke="#3a3a3a" stroke-width="1.2"/><path d="M3 18h14" stroke="#3a3a3a" stroke-width="1.6"/></svg>',
  vein: '<svg width="20" height="18" viewBox="0 0 20 18" aria-hidden="true"><path d="M3 13 7 5l5-2 5 6-3 6H6z" fill="#f2c63d" stroke="#6b4a08" stroke-width="1.3"/><path d="M8 8l3 1M10 12l3-2" stroke="#fff3c0" stroke-width="1.2"/></svg>',
  post: '<svg width="24" height="22" viewBox="0 0 24 22" aria-hidden="true"><path d="M2 8h20l-2-5H4z" fill="#e05a4a" stroke="#5a1a12" stroke-width="1.2"/><path d="M6 3 5 8M10 3v5M14 3v5M18 3l1 5" stroke="#fff" stroke-width="1.4"/><rect x="4" y="8" width="16" height="10" fill="#e9d2a6" stroke="#5a1a12" stroke-width="1.2"/><rect x="10" y="12" width="4" height="6" fill="#7a4a24"/></svg>',
};

/** The nations' names by index (screens/demowin.mjs order; proper nouns, the same in both languages). */
const NATION_NAMES = ['Aster', 'Borealis', 'Cinder', 'Dunmar', 'Ember', 'Fjordal'];

/** The Library's stage label in the page's language (fix-595b, verify-pr595 F4: "Lib N" was English on the JA page). */
const libLabel = (stage, lng) => (lng === 'ja' ? `図書館 ${stage}` : `Lib ${stage}`);

/** The marks to draw from the world's map-changes record: `[{kind, hex, label}]` (pure but for the page language: the tests read it). */
export function marksOf(rec, lng = lang()) {
  if (!rec || !Array.isArray(rec.highways)) return [];
  const out = [], key = h => `${h.q},${h.r}`, taken = new Set();
  const put = (kind, hex, label = null) => { out.push({ kind, hex: { q: hex.q, r: hex.r }, label }); taken.add(key(hex)); };
  for (const w of rec.wonders ?? []) put('wonder', w.hex, null);
  for (const x of rec.posts ?? []) put('post', x.hex, null);
  for (const f of rec.finds ?? []) put(f.kind === 'ruin' ? (f.taken === null ? 'ruin' : 'ruinDone') : 'vein', f.hex, f.kind === 'vein' && f.owner !== null ? NATION_NAMES[f.owner] ?? null : null);
  for (const q of rec.quarters ?? []) for (const l of q.libraries) if (!taken.has(key(l))) put('library', l, libLabel(q.stage, lng));
  for (const q of rec.quarters ?? []) for (const h of q.quarter) if (!taken.has(key(h))) put('quarter', h, null);
  for (const h of rec.highways) if (!taken.has(key(h))) put('highway', h, null);
  for (const h of rec.roads ?? []) if (!taken.has(key(h))) put('road', h, null);
  return out;
}

/** Start the marks (once; the page's document). Nothing is drawn unless the world has the map changes on. */
export function startMapHud(doc = globalThis.document) {
  if (!doc || doc.getElementById('demo-mc-style')) return;
  const style = doc.createElement('style');
  style.id = 'demo-mc-style'; style.textContent = CSS;
  doc.head.appendChild(style);
  const layer = doc.createElement('div');
  layer.id = 'demo-mapchanges';
  (doc.getElementById('frontier') ?? doc.body).appendChild(layer);
  let map = null, last = [], html = '', recKey = '';
  const P = FrontierMap.prototype, draw = P.draw;
  P.draw = function (...a) { map = this; return draw.apply(this, a); };
  function place() {
    if (!map || typeof map.project !== 'function' || !last.length) { if (html) { layer.innerHTML = ''; html = ''; } return; }
    const out = [];
    for (const m of last) {
      const w = project(m.hex.q, m.hex.r), s = map.project(w.x, w.y);
      if (!s || !Number.isFinite(s.x) || s.x < 0 || s.y < 132 || s.x > innerWidth || s.y > innerHeight) continue;
      if (map.canvas && doc.elementFromPoint && topUnderCover(doc, s.x, s.y) !== map.canvas) continue;
      out.push(`<div class="demo-mc ${m.kind}" data-mc="${m.kind}" data-hex="${m.hex.q},${m.hex.r}" style="left:${Math.round(s.x)}px;top:${Math.round(s.y)}px">${SVG[m.kind]}${m.label ? `<span>${m.label}</span>` : ''}</div>`);
    }
    const next = out.join('');
    if (html !== next) { layer.innerHTML = next; html = next; }
  }
  async function poll() {
    try {
      const live = await globalThis.__wyllsDemo?.world?.();
      last = live?.mapChanges ? marksOf(live.mapChanges()) : [];
      const k = JSON.stringify(last); if (k !== recKey) { recKey = k; loop.wake(); }
    } catch { /* the world is not made yet (or is reloading): the next poll */ }
  }
  const loop = redrawLoop(doc);
  loop.add(place);
  setInterval(poll, 1000);
  poll();
}
