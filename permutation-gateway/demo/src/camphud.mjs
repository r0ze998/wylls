// The walletless demo's camp markers (demo-npc-camps): a tent over every standing bandit camp of the in-page world, with
// its defenders, drawn over the page's map. Bundled into the page (src/page-app.mjs), so it shares the page's map; it
// reads the in-page world directly (`__wyllsDemo.world()` → `camps()`): no request, nothing signed, nothing the page's
// own code depends on.
//
// Why a marker of its own: the page draws a camp only on a tile in sight (map/sprites.mjs: survey level 3), and the
// demo's camps stand away from every village (web/frontier/democamps.mjs), so most are under the fog. The marker shows
// where each camp is and how many defend it — the map's tile card (in sight) adds its loot — so a first-time player can
// pick one (Q-NPC-7: the camps are shown through the fog).
import { FrontierMap } from '../../../permutation-server/web/frontier/map/fmap.mjs';
import { FS } from '../../../permutation-server/web/frontier/fstate.mjs';
import { tileHex } from '../../../permutation-server/web/frontier/fgeo.mjs';
import { project } from '../../../permutation-server/web/map.mjs';
import { redrawLoop } from './redraw.mjs';
import { topUnderCover } from './loadcover.mjs';
import { topUnderLayers } from './loadcover.mjs';

const CSS = `
.demo-camp{position:fixed;z-index:2;pointer-events:none;transform:translate(-50%,-100%);display:flex;flex-direction:column;align-items:center;font:700 11px/1 var(--ui)}
.demo-camp svg{filter:drop-shadow(0 1px 2px rgba(0,0,0,.6))}
.demo-camp span{margin-top:1px;padding:1px 4px;border-radius:4px;background:rgba(58,20,14,.9);color:#ffd9c2;white-space:nowrap}
`;

/** The tent (one colour: a neutral camp is no nation's). */
export const TENT_SVG = '<svg width="24" height="20" viewBox="0 0 24 20" aria-hidden="true"><path d="M12 1.5 1.5 18.5h21z" fill="#8a3b25" stroke="#3a140e" stroke-width="1.3" stroke-linejoin="round"/><path d="M12 6.5 8 18.5h8z" fill="#2a0f0a"/><path d="M12 1.5v-1" stroke="#3a140e" stroke-width="1.3"/></svg>';

/** The markers to draw: every standing camp of the world's camps record `[{p, q, tile, troops}]`. */
export const markersOf = rec => (rec?.v === 1 && Array.isArray(rec.camps) ? rec.camps.filter(c => c.up).map(c => ({ p: c.p, q: c.q, tile: c.tile, troops: c.troops })) : []);

/** Start the markers (once; the page's document). */
export function startCampHud(doc = globalThis.document) {
  if (!doc || doc.getElementById('demo-camp-style')) return;
  const style = doc.createElement('style');
  style.id = 'demo-camp-style'; style.textContent = CSS;
  doc.head.appendChild(style);
  const layer = doc.createElement('div');
  layer.id = 'demo-camps';
  // (fix-loop32, LP32 BREAK-7: the map's markers live in the page's own <main id="frontier">, the stacking context of the map
  //  and the HUD: from <body> their z-index 2 put them over everything in it — the right drawer, its report, the notices)
  (doc.getElementById('frontier') ?? doc.body).appendChild(layer);
  let map = null, last = [], html = '', recKey = '';
  // the page's map instance (its draw is wrapped once to learn it, as the goal card's flags do; the wraps chain)
  const P = FrontierMap.prototype, draw = P.draw;
  P.draw = function (...a) { map = this; return draw.apply(this, a); };
  function place() {
    if (!map || typeof map.project !== 'function' || !last.length) { if (html) { layer.innerHTML = ''; html = ''; } return; }
    const out = [];
    for (const c of last) {
      const h = tileHex(c.p, c.q, c.tile), w = project(h.q, h.r), s = map.project(w.x, w.y);
      // (not under the page's top bar, nor off screen)
      if (!s || !Number.isFinite(s.x) || s.x < 0 || s.y < 132 || s.x > innerWidth || s.y > innerHeight) continue;
      // (only where the map itself is on top: not over a drawer, a report, a card or the HUD — the markers take no
      //  pointer events, so the hit test sees what is under them; it looks through the load cover — loadcover.mjs
      //  topUnderCover — so the markers are there when the cover goes, verify-pr408 D-1)
      // (prep-503hit, for Q-503HIT-3 — awaiting r0ze: a walking traveler's marker is map too, as for every other overlay's hit
      //  test (redraw.mjs MARKS): a tent under it was hidden until the traveler walked off and then popped in on a later redraw
      //  — smoke-steady S0 saw it 2.3 s after the cover went, with the camera still. The tent now stands under the traveler)
      const top = map.canvas && doc.elementFromPoint ? topUnderCover(doc, s.x, s.y - 8) : null;
      if (map.canvas && doc.elementFromPoint && (top?.closest?.('#demo-travelers') ? topUnderLayers(doc, s.x, s.y - 8, '#demo-travelers') : top) !== map.canvas) continue;
      out.push(`<div class="demo-camp" data-camp="${c.p},${c.q},${c.tile}" style="left:${Math.round(s.x)}px;top:${Math.round(s.y)}px">${TENT_SVG}<span>${Number(c.troops)}</span></div>`);
    }
    // (compared with what was written, not with innerHTML: the browser writes the tent's <path/> back as <path></path>, so
    //  that never matched and the markers were made anew every frame — demo-overlay-perf)
    const next = out.join('');
    if (html !== next) { layer.innerHTML = next; html = next; }
  }
  async function poll() {
    try { const live = await globalThis.__wyllsDemo?.world?.(); last = markersOf(live?.camps ? live.camps() : null);
      // (fix-loop33: the tents' own numbers, for the march card — hud/marchcard.mjs: it said "Unknown" beside a tent's 300)
      FS.campTents = new Map(last.map(c => [`${c.p},${c.q}`, { tile: c.tile, troops: Number(c.troops) }]));
      const k = JSON.stringify(last); if (k !== recKey) { recKey = k; loop.wake(); } } catch { /* the world is not made yet (or is reloading): the next poll */ }
  }
  // placed again only when something moved: the map's picture, the page, a camp (redraw.mjs; demo-overlay-perf — it was
  // every frame, each with a hit test per camp)
  const loop = redrawLoop(doc);
  loop.add(place);
  setInterval(poll, 1000);
  poll();
}
