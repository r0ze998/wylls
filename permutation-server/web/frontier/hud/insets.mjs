// What the HUD covers (UX design sections 4 and 6): the map canvas is
// full-bleed and the strip, the drawer, the dock and the phone sheet float
// over it, so "centre on X" must mean the centre of the part nothing
// covers. One function measures that from the page; the camera (map track)
// and the shell use the same numbers.
//
//   hudInsets()  → {top, right, bottom, left}  CSS px of the canvas covered at each edge
//   freeCentre() → {x, y, width, height}       the free rectangle's centre and size, canvas coordinates
//
// The corner pieces (plate, minimap, objective) are small and are not
// counted: a target may stand beside them. The one exception: beside a drawer
// open in the left corner, where the map's keys take a good part of the rest.
// No DOM (tests): all zero.

const rectOf = el => (el?.getBoundingClientRect ? el.getBoundingClientRect() : null);
const shown = (el, view) => {
  if (!el || el.hidden) return false;
  const s = view?.getComputedStyle?.(el);
  return !s || (s.display !== 'none' && s.visibility !== 'hidden');
};

/**
 * (fix-687-n4, verify-687-delta N-4) The box of a demo button (Travelers / Relations) the foot inset reads. The demo
 * publishes `data-foot-top` (demo/src/travelhud.mjs setFootTops): the top it would stand at with no map-drawn plate taken —
 * the plates move with the camera, and the camera reads this inset, so the inset must not read a place a plate decided
 * (that was a loop: 7 round trips in 5 s at 390x844). 'none': no such place, not counted. A button without the attribute
 * (another page, a test) is read where it stands, shown. Pure but for the element's own box.
 */
export function footBox(el, view) {
  if (!el || el.hidden) return null;
  const ft = el.dataset?.footTop;
  if (ft === undefined) { const r = rectOf(el); return r && shown(el, view) ? r : null; }
  const top = Number(ft), r = ft === 'none' || ft === '' || !Number.isFinite(top) ? null : rectOf(el);
  return r ? { top, bottom: top + r.height, left: r.left, right: r.right, width: r.width, height: r.height } : null;
}

/** (fix-opening) Room kept free under the goal card's one-line strip after Join on a phone, for the village's name plate (CSS px). */
export const JOIN_PLATE_ROOM = 28;

/** The canvas edges the HUD covers, in CSS px: the strip above; the open drawer (desktop) at the side where it stands; the sheet, the dock or the bar below. */
export function hudInsets(doc = globalThis.document) {
  const zero = { top: 0, right: 0, bottom: 0, left: 0 };
  const canvas = doc?.getElementById?.('frontier-map');
  const c = rectOf(canvas);
  if (!c || !c.width || !c.height) return zero;
  const view = doc.defaultView;
  const out = { ...zero };
  const strip = rectOf(doc.getElementById('topbar'));
  if (strip) out.top = Math.max(0, Math.min(c.bottom, strip.bottom) - c.top);
  // what stands from `y` down covers the map's foot; what hangs down to `y` covers its top, as long as 96 px stay free
  const foot = y => { out.bottom = Math.max(out.bottom, c.bottom - y); };
  const head = y => { out.top = Math.max(out.top, Math.min(y - c.top, c.height - out.bottom - 96)); };
  const narrow = (view?.innerWidth ?? 1440) < 760;
  const panel = doc.getElementById('panel'), p = rectOf(panel);
  const sheet = !!panel && view?.getComputedStyle?.(panel).position === 'absolute';
  // (the corner HUD, owner 2026-12-18: a wide screen's drawer stands in the map's bottom-LEFT corner. It was still counted
  //  from the right, as covering all but the map's first 12 px: the Home button (「自分の村へ移動」), pressed with a drawer
  //  open, put the village under the goal card. `column`: the right edge of what stands in that corner, 0 with no drawer there)
  let column = 0;
  if (p && shown(panel, view)) {
    if (sheet) foot(Math.max(c.top, p.top));
    // a wide document stands over the middle of the map: it is not an edge, and nothing is counted for it
    else if (panel.dataset.drawer === 'open' && !panel.dataset.doc) {
      if (p.left + p.right < c.left + c.right) column = p.right;
      else out.right = Math.max(0, c.right - Math.max(c.left, p.left));
    }
    // the nation choice stands along the foot of the map: the free part is what is above its banners
    else if (panel.dataset.drawer === 'open' && panel.dataset.doc === 'stage') foot(Math.max(c.top, p.top));
  }
  // the dock, and the action bar that stands where the dock stands while the viewer's own village or host is selected
  // (hud/hand.mjs). On top of the corner's drawer they are part of that column, not of the map's foot
  for (const el of [doc.querySelector?.('nav.tabs'), doc.getElementById('hand')]) {
    const r = rectOf(el);
    if (!r || !shown(el, view) || !(r.height > 0) || r.top >= c.bottom) continue;
    if (r.left < column) column = Math.max(column, r.right);
    else foot(r.top);
  }
  // (and its card while a tile is being chosen on the board for it: the board's subject is framed above the card)
  const card = doc.getElementById('hand-pop'), k = rectOf(card);
  if (k && shown(card, view) && card.dataset.mode === 'card' && (card.dataset.pop === 'muster' || card.dataset.pop === 'keeps' || card.dataset.pop === 'expedition-compose' || card.dataset.pick === 'dress' || card.dataset.pick === 'build' || (CARDS_OVER_BOARD.includes(card.dataset.pop) && !narrow)) && k.height > 0 && k.top < c.bottom) foot(k.top);
  // beside that column the map's keys (the lens chips over the zoom buttons and the minimap) stand in the middle of what a
  // narrow window has left (1024 x 768, 768 x 1024): free is what lies beside them or what lies above them, the larger of the two
  if (column) {
    out.left = column - c.left;
    const keys = rectOf(doc.getElementById('lenses'));
    if (keys?.height) {
      if ((keys.left - column) * (c.height - out.top - out.bottom) > (c.right - column) * (keys.top - c.top - out.top)) out.right = c.right - keys.left;
      else foot(keys.top);
    }
  }
  // (fix-opening, owner Q-LP86-1 (a), r0ze 2026-12-10 17:58; loop-play86 LP86-1 / loop-play87 LP87-1: on a phone the
  //  opening put the village in the middle of the free part — under the demo's goal card, which stands across the map
  //  under the top bar. The card folded to its one-line strip at Join (demo/src/goalhud.mjs dg-join-fold, until the player
  //  opens it or touches the map) is counted as covering the top, as long as 96 px stay free above what covers the foot)
  const goal = doc.getElementById?.('demo-goal'), gr = rectOf(goal);
  if (narrow && gr && shown(goal, view) && goal.classList?.contains?.('dg-join-fold') && gr.height > 0 && gr.top < c.top + c.height / 2) {
    // (JOIN_PLATE_ROOM below it: the village's name plate stands above the village, and at 360x640 its top half went under the strip)
    head(gr.bottom + JOIN_PLATE_ROOM);
    // (and the demo's Travelers / Relations buttons standing on the sheet's edge, below the card: the village's
    //  palisade stood under them on the first village's sheet, 390x844; only where they stand ON that edge — with the sheet
    //  down they may stand under the card, 430x932 JA, and the whole map below them was counted as covered)
    // (fix-687-n4, verify-687-delta N-4: read where the demo placed them for this — `footBox` — never where a plate moved them)
    for (const el of [doc.getElementById?.('demo-trav-list'), doc.getElementById?.('demo-rel-btn')]) {
      const r = footBox(el, view);
      if (r && r.height > 0 && r.top >= gr.bottom && r.top < c.bottom - out.bottom && r.bottom >= c.bottom - out.bottom - 64) out.bottom = Math.max(out.bottom, Math.min(c.bottom - r.top, c.height - out.top - 96));
    }
  }
  // The phone's notices span the board. A boundary editor must frame its
  // next tile between those notices and the compact route card.
  // (fix-lp66b, owner Q-LP66-4 (a): so must the tile pick of a building — loop-play66 BREAK-1: at 390x844 every lit tile
  //  stood under the turn's notice and the demo's goal card, #demo-goal; both are counted as covering the top here)
  const buildPick = shown(card, view) && card?.dataset.pick === 'build';
  if (narrow && shown(card, view) && (card?.dataset.pop === 'expedition-compose' || buildPick)) {
    for (const el of [...(doc.querySelectorAll?.('#feed > *') ?? []), ...(buildPick ? [doc.getElementById?.('demo-goal')] : [])]) {
      const r = rectOf(el);
      if (r && shown(el, view) && r.width >= c.width * 0.5 && r.height > 0) head(r.bottom);
    }
  }
  // (fix-bi3, owner Q-VPR531-1 (a): a short screen — a phone held sideways — too. Its row under the top bar is the demo's
  //  tag ("Playable demo … Start over"), the folded goal card and the notices, none half the map wide: each is counted as
  //  covering the top while a building's tile is picked, so the lit tiles stand between that row and the chip row)
  if (buildPick && (view?.innerHeight ?? 900) <= 500) {
    for (const el of [doc.getElementById?.('sample-tag'), doc.getElementById?.('demo-goal'), ...(doc.querySelectorAll?.('#feed > *') ?? [])]) {
      const r = rectOf(el);
      if (r && shown(el, view) && r.height > 0 && r.top < c.top + c.height / 2) head(r.bottom);
    }
  }
  // a phone with the prototype rule "banners" on: its chip, its score and the notices under them stand across the top
  // of the map, one under the other. A notice's 見る flew to the banner it told of and set it down under that very
  // notice (the loss states on real records, 2026-10-11: the pole and its count were not in sight). They are counted
  // as covered, as long as a third of the map's height stays free between them and the sheet.
  if (sheet && doc.body?.dataset?.proto) {
    let top = out.top;
    for (const el of [doc.getElementById('proto-chip'), doc.getElementById('proto-score'), ...(doc.querySelectorAll?.('#feed > *') ?? [])]) {
      const r = rectOf(el);
      if (r && shown(el, view) && r.height > 0 && r.width >= c.width * 0.5 && r.bottom > c.top) top = Math.max(top, r.bottom - c.top);
    }
    out.top = Math.max(out.top, Math.min(top, c.height - out.bottom - c.height / 3));
  }
  return out;
}

/** The centre and size of the part of the canvas nothing covers (canvas coordinates, CSS px). */
export function freeCentre(doc = globalThis.document) {
  const canvas = doc?.getElementById?.('frontier-map');
  const c = rectOf(canvas);
  if (!c) return { x: 0, y: 0, width: 0, height: 0 };
  const i = hudInsets(doc);
  const width = Math.max(1, c.width - i.left - i.right), height = Math.max(1, c.height - i.top - i.bottom);
  return { x: i.left + width / 2, y: i.top + height / 2, width, height };
}

/**
 * The HUD's pieces as client rectangles (UX design 11.6, 11.11): `[{id, x, y, width, height}]` of what is shown
 * now — the two plaques and the dial, the search, the to-do tab and its list, the plate, the dock, the minimap with its
 * lens chips, the map's button column, each notice of the stack, a milestone's banner, and the open drawer (the
 * phone's sheet too). The map keeps its labels and anchored marks out of them (`__wyllsMap.setNoGo`, called by
 * app.mjs after layout); the effects keep their words out of them (fx/safe.mjs reads the same list through
 * `__wyllsHud.noGo()`). A wide document or the nation choice covers the map on purpose and is listed as one rectangle.
 * `{map: true}`: with the pieces of NO_GO_MAP, which the map's labels alone step round (the demo's goal card).
 */
/**
 * The bar's cards that count as covering the foot of the map: the card of a new host (its tile is chosen on the board
 * above it) and the village's wide cards (training, the promotion), which stood over the village itself at 1440 x 900:
 * the camera keeps the village in the part of the map they leave free (app.mjs setPop).
 */
export const CARDS_OVER_BOARD = Object.freeze(['muster', 'train', 'promote']);
export const NO_GO = Object.freeze([
  ['plaque-left', '#topbar .strip-l'], ['dial', '#bell-pill'], ['plaque-right', '#topbar .strip-r'],
  ['search', '#search-btn'], ['search-field', '#map-search'], ['todo', '#rail .todo-tab'], ['todo-list', '#rail .todo-list'], ['plate', '#rail .plate'], ['dock', 'nav.tabs'], ['hand', '#hand'], ['hand-card', '#hand-pop[data-mode="card"]'], ['hand-fan', '#hand-pop[data-mode="fan"] .fan-tok'],
  ['lenses', '#lenses'], ['minimap', '#minimap-canvas'], ['map-tools', '.map-tools'], ['notices', '#feed > *'], ['banner', '#mile-banner'],
  // (verify-pr197: a local test world's standing notice, folded over the dock — the page feeds this list, so the map's own
  //  NOGO_SELECTORS entry alone never reached the label pass: the wide land's plates stood under the notice)
  ['local-play-session', '#local-play-session'],
  // (verify-pr197: the provinces-held strip under the plaque — wider than #hud-tl — had no piece: the wide land's plates
  //  stood half under 「支配する州」 at the top of the map)
  ['provinces', '#prov-strip'],
  // (territory-video-3: the wide land's key, beside the map tools — map/widelegend.mjs)
  ['wide-legend', '#wide-legend'],
  // (the prototype rule "banners": its fixed chip and its score, present only in a sample world that serves it)
  ['proto-chip', '#proto-chip'], ['proto-chip-map', '.proto-chip-map'], ['proto-score', '#proto-score'], ['drawer', '#panel'],
  // (demo-phone-layout2, loop-play36 nit-8: the left column's "While you wait" panel had no piece — a map caption,
  //  「軍勢を編成」 / "Host formed", stood over its open card)
  ['wait', '#rail .waitp'],
]);
/**
 * (fix-fml1 — owner r0ze 2026-12-06 18:59, Q-FML-1 (a)) The pieces the MAP's labels alone step round (`noGoRects(doc,
 * {map: true})` → `__wyllsMap.setNoGo`, app.mjs publishNoGo): the walletless demo's goal card. A village's name plate, a
 * build ring's tag or the guide's words were nudged out from under the plaque or a notice and stood half under the card,
 * which was on no list (390 x 844: 58 labels cut at 43 of 50 places of the village round the folded card). The effects do
 * not read it: their captions ask the page itself what lies at their place and are never moved (fx/effects.mjs
 * strictTagPlace, #537 / #541), and a banner's free band (fx/safe.mjs) stays what it was.
 */
export const NO_GO_MAP = Object.freeze([['demo-goal', '#demo-goal']]);
export function noGoRects(doc = globalThis.document, { map = false } = {}) {
  if (!doc?.querySelector) return [];
  const view = doc.defaultView;
  const out = [];
  for (const [id, sel] of map ? [...NO_GO, ...NO_GO_MAP] : NO_GO) {
    // (the notices are a stack: each one is a piece, the column they stand in is not)
    // (the effects' sample page stands its own notice beside them, fx/demo.mjs: it is a piece like any other)
    const els = id === 'notices' ? [...(doc.querySelectorAll?.(sel) ?? []), ...(doc.querySelectorAll?.('#fx-demo-feed > *') ?? [])] : id === 'hand-fan' ? [...(doc.querySelectorAll?.(sel) ?? [])] : [doc.querySelector(sel)];
    for (const el of els) {
      if (!el || !shown(el, view)) continue;
      if (id === 'drawer' && el.dataset?.drawer !== 'open' && view?.getComputedStyle?.(el).position !== 'absolute') continue;
      const r = rectOf(el);
      if (!r || !(r.width > 0) || !(r.height > 0)) continue;
      out.push({ id, x: Math.round(r.left), y: Math.round(r.top), width: Math.round(r.width), height: Math.round(r.height) });
    }
  }
  return out;
}
