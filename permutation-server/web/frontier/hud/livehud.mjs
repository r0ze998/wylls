// The live shared map's phone layout and corner HUD (v1-live-phone-hud, Public Persistent World v1 pillar 5b): what the
// walletless demo's own HUD modules (permutation-gateway/demo/src/goalhud.mjs, phonelayout.mjs, phoneplay.mjs) do for the
// shared parts of the page — the village sheet, the village bar, the notices, the left column — done here for the pages
// that have no demo HUD: the devnet page and local play. The game page (frontier/index.html) loads it with its own module
// tag, after app.mjs; the demo's build drops that tag (demo/build.mjs, held by demo/check.mjs), so the demo — whose first
// load is at its 4,608 KiB budget — loads nothing of it and its first-load script is unchanged.
//
//   1. a phone held sideways (hud/phonelines.mjs SIDEWAYS) is laid out sideways: <body class="dpl-sideways-ok">, as after
//      the demo's "Continue sideways anyway". The live page asks no one to turn the phone (its own cards — the devnet
//      join, the key cards, the refusals — are made to fit sideways). The class also keeps the corner HUD (frontier.css,
//      corner-hud, PR #800) off such a phone: 844x390 is 760 px wide, and there the corner put the village bar and the
//      dock tabs under the top bar (before: tabs at y −7).
//   2. while the viewer holds a village, on a phone: <body class="dpl-play"> — the demo's phone-play rules (#707,
//      Q-LP89-1 (a), Q-PP-2/3/4 (a)): one-line notices that leave after ~4 s (kept in More → Notifications), and the
//      sideways one-row village bar and plate (hud/phonelines.mjs, the same code the demo runs).
//   3. a wide screen (760 px and wider, not a phone held sideways): the corner HUD's two measured lengths that the
//      demo's goalhud.mjs / phonelayout.mjs set and the live page never had — `--corner-rail` (the left column's height:
//      the village bar stands above it, not over it) and `--corner-feed-bottom` (the notices stand just above the corner
//      stack: the left column, the village bar, the dock tabs, an open village sheet). Without them the bar lay over the
//      left column's plate and the notices stood at a fixed 420 px, over "While you wait" and, with the sheet open, over
//      the village bar. A column too tall for the room under the search button scrolls inside.
//      (fix-host-bar-desktop-overlap-1223: under 1400 px the stylesheet stands the column above the bar instead, and a
//      host's bar — the one bar the column shows beside — keeps the corner there whatever `--corner-rail` says.
//      fix-host-bar-desktop-1400-1223, Q-FHBD-1 (a): from 1400 px too — a host's bar keeps the corner at every width
//      and the column stands above it; `--corner-rail` is 0 under a village's bar and no longer places a host's.)
// Layout only: nothing is saved, nothing is sent.
import { FS } from '../fstate.mjs';
import { SIDEWAYS, startPhoneLines, lineToasts } from './phonelines.mjs';

/** Wide enough for the corner HUD (frontier.css corner-hud: min-width 760px). */
export const CORNER_MIN_W = 760;
/** (goalhud.mjs floorOf, mirrored) A box counts in the corner stack when its left edge is within this many px of the screen's left. */
export const CORNER_LEFT = 440;
/** (goalhud.mjs floorOf) …and its foot is below this share of the screen's height. */
export const CORNER_LOW = 0.35;
/** The notices' gap above the stack and under the search button (px). */
export const GAP = 8;

/**
 * The corner stack's top, from boxes `{top, bottom, left, width, height}` (client px) in a screen `vh` high: the highest
 * top of every box in the bottom-left corner (goalhud.mjs floorOf's filter: at least 8 px each way, left edge within
 * CORNER_LEFT, foot below CORNER_LOW of the screen). `vh − 12` when none. Pure.
 */
export function stackTop(boxes, vh) {
  const tops = boxes.filter(r => r && r.height >= 8 && r.width >= 8 && r.left <= CORNER_LEFT && r.bottom >= vh * CORNER_LOW).map(r => r.top);
  return tops.length ? Math.min(...tops) : vh - 12;
}
/**
 * (p3-livehud-phone-readability-1225) The bar's box with the strip of five marks that rides its top edge: from the strip's
 * top when the strip stands on the bar (it meets the bar's top edge, within its width). The strip alone is not enough for
 * stackTop: with a sheet open in the corner the bar is lifted, the strip's own foot is then above CORNER_LOW of the screen,
 * and it did not count — at 1440 × 900 EN and 1280 × 800 it lay over the last 27 px of the notice, across its "View". Pure.
 */
export function barBox(bar, strip) {
  const on = bar && strip && strip.width > 0 && strip.top < bar.top && strip.bottom >= bar.top - GAP && strip.left >= bar.left && strip.left + strip.width <= bar.left + bar.width;
  return on ? { top: strip.top, bottom: bar.bottom, left: bar.left, width: bar.width, height: bar.bottom - strip.top } : bar;
}
/**
 * Where the notices stand on a wide screen: `bottom` (px from the screen's foot) just above the stack's top `top`, and
 * `cap`, the column's max-height down from `under` (the foot of what stands at the top left: the search button), at least
 * 72 px (one notice; it scrolls inside). Pure.
 */
export function feedPlace(top, vh, under) {
  return { bottom: Math.max(GAP, Math.ceil(vh - top + GAP)), cap: Math.max(72, Math.floor(top - GAP - under - GAP)) };
}

const shown = el => {
  if (!el || el.hidden || typeof el.getClientRects !== 'function' || !el.getClientRects().length) return false;
  const s = globalThis.getComputedStyle?.(el);
  return !s || (s.display !== 'none' && s.visibility !== 'hidden' && Number(s.opacity) >= 0.05);
};
/**
 * (fix-notice-band-lag-1222, D-playlocal-823-main-1) The milestone's line where it will stand: it comes in faded, 12 px
 * higher (frontier.css `mile-in`, .5 s). The pass that comes with its showing saw nothing (opacity 0 is not `shown`), or
 * later a foot up to 12 px too high, and the notices stayed under its right part until the slow pass. `box` its box now,
 * `transform` its computed transform now (`matrix(a, b, c, d, tx, ty)`), `moving` while an animation runs on it: the box
 * less the rise still to go (at rest the line has no vertical shift). Pure.
 */
export function restBox(box, transform = '', moving = false) {
  const dy = moving ? Number(/^matrix\(([^)]+)\)$/.exec(String(transform).trim())?.[1].split(',')[5]) : 0;
  return Number.isFinite(dy) && dy !== 0 ? { left: box.left, right: box.right, top: box.top - dy, bottom: box.bottom - dy, width: box.width, height: box.height } : box;
}
const isLine = e => e?.id === 'mile-banner';
const lineBox = e => { const r = e.getBoundingClientRect(); let moving = false; try { moving = (e.getAnimations?.().length ?? 0) > 0; } catch { moving = false; } return moving ? restBox(r, globalThis.getComputedStyle?.(e)?.transform, true) : r; };
// (the line counts from its first frame, whatever its opacity, at its resting box: laidOut, below)
const boxes = (doc, sel) => [...doc.querySelectorAll(sel)].filter(e => (isLine(e) ? laidOut(e) : shown(e))).map(e => (isLine(e) ? lineBox(e) : e.getBoundingClientRect()));
// (FS.wideHoldings is fwide.mjs parseWideInventory's record — {status, slots: [{holding}]} —, not a list: verify-pr810)
const joined = () => (FS.holdings?.length ?? 0) > 0 || (FS.wideHoldings?.slots ?? []).some(s => s?.holding);
const setVar = (root, k, v) => { if (v === null) { if (root.style.getPropertyValue(k)) root.style.removeProperty(k); } else if (root.style.getPropertyValue(k) !== v) root.style.setProperty(k, v); };

/**
 * The left column's max-height (px), or 0 for none: a column `h` high (its content, scrollHeight) whose foot stands at
 * `bottom` starts no higher than GAP under `under` (the search button's foot); it then scrolls inside, at least 60 px —
 * goalhud.mjs railFit's rule (the demo caps it under its goal card). At 844x390 the column ran 40 px past the screen's top,
 * under the top bar: "While you wait" and its first row could not be read or pressed. Pure.
 */
export function railCap(h, bottom, under) {
  const room = Math.floor(bottom - under - GAP);
  return h > room ? Math.max(60, room) : 0;
}
// (verify-pr810, Q-PL823-1 ★(a)) while the village bar is up the column itself is hidden and only its "While you wait"
// shows (frontier.css body[data-hand="village"] .rail { visibility: hidden } / .rail .waitp { visibility: visible }),
// lifted above the bar. On a phone held sideways (844x390) when less than 60 px of room remains under the search button
// — or while the More sheet is open — "While you wait" is hidden until the village bar / More sheet closes, instead of
// extending uncapped past the top of the screen over the search button and provinces strip. Pure.
export function waitHidden({ side, narrow, railShown, bottom, under, drawerOpen }) {
  return Boolean(side && !narrow && (drawerOpen || (!railShown && bottom - under - GAP < 60)));
}
const partShown = rail => [...(rail.children ?? [])].some(shown);
function railFit(rail, under, narrow, side = false, drawerOpen = false) {
  if (!rail) return;
  const bottom = rail.getBoundingClientRect().bottom;
  const rShown = shown(rail);
  const hideWait = waitHidden({ side, narrow, railShown: rShown, bottom, under, drawerOpen });
  const waitp = rail.querySelector?.('.waitp');
  if (waitp?.style) {
    const vis = hideWait ? 'hidden' : '';
    const pe = hideWait ? 'none' : '';
    if (waitp.style.visibility !== vis) waitp.style.visibility = vis;
    if (waitp.style.pointerEvents !== pe) waitp.style.pointerEvents = pe;
  }
  const on = !narrow && (rShown || (!hideWait && partShown(rail) && bottom - under - GAP >= 60));
  const cap = on ? railCap(rail.scrollHeight, bottom, under) : 0;
  const v = cap ? `${cap}px` : '';
  if (rail.style.maxHeight !== v) { rail.style.maxHeight = v; rail.style.overflowY = cap ? 'auto' : ''; }
  // (what the stylesheet's mark needs: the room itself — not `on`, which reads whether a part of the column shows, and
  //  "While you wait" starts hidden by that mark until this says it fits)
  return !narrow && !rShown && !hideWait && !!waitp && !waitp.hidden && (waitp.getClientRects?.().length ?? 0) > 0 && bottom - under - GAP >= 60;
}
/**
 * (fix-sideways-wait-column-1223, D-playlocal-823-main-2) What a phone held sideways tells the stylesheet about "While you
 * wait" (`<body data-live-wait>`, frontier.css): 'fit' — the village bar is up and this pass measured 60 px or more for
 * it under the search button (`fits`, railFit) and no card of the bar is open (`card`: the room is then measured down to
 * the card's foot, not the bar) —, 'fold' — the bar is up and it does not fit —, 'side' with no village in hand; `null`
 * (no mark) off such a phone. The stylesheet shows it above the bar only under 'fit', and keeps its box
 * under the search button by itself: every other state starts hidden. Hiding it after measuring (Q-PL823-1) came a frame
 * or more late each time the bar went up — it stood at y −7…55, over the search button and under the top bar, for 1–3
 * frames — and an open card of the bar or the More sheet left it behind them. Pure.
 */
export function waitMark({ side, narrow, hand, fits, card = false }) {
  if (!side || narrow) return null;
  return hand !== 'village' ? 'side' : fits && !card ? 'fit' : 'fold';
}

/**
 * (v1-fix-li LI-6) Where the notices stand on a wide screen: 'corner' — above the corner stack, `cap` px high (feedPlace)
 * — while the room there holds one notice (ONE_NOTICE px); else 'top', the top of the right column, under the top bar
 * (frontier.css `#feed[data-live-spot="top"]`). With the village bar and "While you wait" up at 1280 × 800 the room was
 * 0 and the 72 px column stood over the search button and the provinces-held strip. Pure.
 */
//  (fix-host-bar-desktop-1400-1223) `need` the first notice's own height: a room of 72 px or more that is still shorter
//   than the notice cut it there — at 1440 × 900 JA with a host in hand the room above the column was 83 px and the
//   102 px notice lost its last line (11 of 17 px shown). Such a room does not hold one notice: 'top'
export const ONE_NOTICE = 72;
/**
 * (fix-sideways-bar-dial-overlap-1223, D-fix-host-bar-desktop-1400-1223-5) A phone held sideways: the one notice's cap
 * (px) in a room `room` px high, from the notice's top down to the top of what stands under it (the bar's strip of five
 * marks, the bar, the dock). GAP less than the room when that holds one notice (ONE_NOTICE) or more; in a shorter room
 * the notice gives up the gap first and then its own height, down to a finger's 44 px, and it scrolls inside. Before, it
 * kept ONE_NOTICE whatever stood under it: at 812 × 375 with a host in hand the room is 65 px and the notice lay 7 px
 * over the strip (22 px at 800 × 360). Pure.
 */
export const SIDE_NOTICE_MIN = 44;
export const sideCap = room => Math.max(Math.floor(room - GAP), Math.min(ONE_NOTICE, Math.max(SIDE_NOTICE_MIN, Math.floor(room))));
/**
 * (launch-lane7, 2026-12-30) …and where it begins: at `base`, some way under the turn dial — or, longer (`need` px) than the room from there
 * down to what stands under it (`foot`), as much higher as it needs, at most right under the dial's bell (`least`). Over a village's bar at
 * 844 × 390 two lines of "your village was occupied" were in sight, and not the sentence that it stays the player's. Pure.
 */
export const sideTop = (base, least, foot, need) => Math.min(base, Math.max(least, Math.floor(foot - GAP - need)));
export const feedSpot = (top, vh, under, need = 0) => (Math.floor(top - GAP - under - GAP) >= Math.max(ONE_NOTICE, need) ? 'corner' : 'top');
/**
 * (v1-fix-li LI-4) A phone held sideways, 760 px and wider (844 × 390, 932 × 430): where the notices stand — 'side', one
 * at a time under the dial (a phone's rule: frontier.css `.feed .toast:nth-child(n + 2)`; More → Notifications lists them
 * all), or 'away' while a sheet is open: they wait behind it as on a phone (the sheet covers them there), only the
 * order's own status (`tx`: a refusal says what to do again) stays. They stood stacked over the World key, the minimap
 * and the dock, the third one past the screen's foot. Pure.
 */
export const sideSpot = (drawerOpen, lineUp = false) => (drawerOpen ? 'away' : lineUp ? 'line' : 'side');
/**
 * (v1-fix-li-2 D-1 / D-2) The right column's notices ('top'): their top, `base` (under the top bar) unless a banner standing
 * across their column (a milestone's line, the stale read, an error line: boxes `{top, bottom, left, right}`) reaches
 * lower — then GAP under it; and their max-height down to `floor` (the map's keys) or, when an open card of the bar
 * reaches into their column, to the card's top while that leaves one notice (ONE_NOTICE) — else the card is left aside
 * (the column keeps its height; feedAside narrows it). The milestone's band moved them to y 240 at 1280–1366 px though it
 * stood clear left of them (uplift.css, the same specificity), and a wide card (Train, x 293–1073) lay over their first
 * 67–110 px. Pure.
 */
//  (v1-polish-1220 A7) `need` the notices' own height: when it is more than the room above the card and the room right of
//   the card holds the column (feedAside), they step aside, whole — at 1366 × 768 EN one notice of 102 px was cut to the
//   80 px above the Train card, its third line half seen
export function topPlace(base, col, banners, floor, card, need = 0) {
  const over = r => !!r && r.right > col.left && r.left < col.right;
  const top = Math.ceil(Math.max(base, ...banners.filter(over).map(r => r.bottom + GAP)));
  const room = Math.floor(card?.top - GAP - top);
  const byCard = over(card) && card.bottom > top && room >= ONE_NOTICE && !(need > room && feedAside(col, card) !== null);
  const low = byCard ? Math.min(floor, card.top) : floor;
  return { top, cap: Math.max(ONE_NOTICE, Math.floor(low - GAP - top)), aside: over(card) && card.bottom > top && !byCard };
}
/**
 * (D-3) The milestone's line (a body child, z 65) paints over every notice: the notices live in `main`, a fixed box —
 * its own stacking context — so no z-index lifts one above the line. While the order's status stands over the line
 * ('line'), the line is cut open where that notice is (`clip-path`, evenodd: the hole also lets taps through to the
 * notice); the rest of the line — its title, its ✕ beside the notice — stays. `b` the line's box, `n` the notice's
 * (client px); `''` when they do not meet. No margin: a 4 px one showed slivers of what lies under the line. Pure.
 */
//  (v1-polish-1220 A9) `rad` the notice's corner radius: the hole is rounded as the notice is (a square hole showed the
//   map in its four corners), each corner only where the notice's own corner lies inside the line
export function lineHole(b, n, pad = 0, rad = 0) {
  const w = b.right - b.left, h = b.bottom - b.top;
  const x1 = Math.max(0, Math.floor(n.left - b.left - pad)), x2 = Math.min(w, Math.ceil(n.right - b.left + pad));
  const y1 = Math.max(0, Math.floor(n.top - b.top - pad)), y2 = Math.min(h, Math.ceil(n.bottom - b.top + pad));
  if (x2 <= x1 || y2 <= y1) return '';
  const r = Math.max(0, Math.min(Math.floor(rad), Math.floor((x2 - x1) / 2), Math.floor((y2 - y1) / 2)));
  if (!r) return `polygon(evenodd, 0 0, ${w}px 0, ${w}px ${h}px, 0 ${h}px, 0 0, ${x1}px ${y1}px, ${x2}px ${y1}px, ${x2}px ${y2}px, ${x1}px ${y2}px, ${x1}px ${y1}px)`;
  const L = n.left - b.left - pad >= 0, R = n.right - b.left + pad <= w, T = n.top - b.top - pad >= 0, B = n.bottom - b.top + pad <= h;
  const [tl, tr, br, bl] = [L && T, R && T, R && B, L && B].map(k => (k ? r : 0));
  const arc = (k, x, y) => (k ? `A${k} ${k} 0 0 1 ${x} ${y}` : '');
  return `path(evenodd, "M0 0H${w}V${h}H0Z M${x1 + tl} ${y1}H${x2 - tr}${arc(tr, x2, y1 + tr)}V${y2 - br}${arc(br, x2 - br, y2)}H${x1 + bl}${arc(bl, x1, y2 - bl)}V${y1 + tl}${arc(tl, x1 + tl, y1)}Z")`;
}
// (laid out, whatever its opacity: the line and a notice fade in — a pass during the fade took the hole away, and the
//  line stood over the notice until the next)
//  (visibility counts: the line steps back, hidden, while a card of the bar is open — frontier.css LP14-13)
const laidOut = el => { if (!el || el.hidden || el.classList?.contains('leaving') || typeof el.getClientRects !== 'function' || !el.getClientRects().length) return false; const cs = globalThis.getComputedStyle?.(el); return !cs || (cs.display !== 'none' && cs.visibility !== 'hidden'); };
function holeLine(doc, feed, on) {
  const line = doc.getElementById('mile-banner');
  if (!line?.style) return;
  const tx = on && feed ? [...(feed.children ?? [])].find(c => c.dataset?.key === 'tx' && laidOut(c)) : null;
  const n = tx && laidOut(line) ? tx.getBoundingClientRect() : null;
  const v = n ? lineHole(line.getBoundingClientRect(), n, 0, parseFloat(globalThis.getComputedStyle?.(tx).borderTopLeftRadius) || 0) : '';
  if (line.style.clipPath !== v) line.style.clipPath = v;
  // (v1-polish-1220 A9) the line's words under the notice step back while it is cut open: only the quote marks of its
  //  saying peeked out at the notice's two sides. Its title and ✕ are never under the notice; the next pass gives them back
  for (const el of line.querySelectorAll?.('.mile-line, .mile-text > .muted, .mile-next') ?? []) {
    const r = v ? el.getBoundingClientRect() : null;
    const h = r && r.right > n.left && r.left < n.right && r.bottom > n.top && r.top < n.bottom ? 'hidden' : '';
    if (el.style && el.style.visibility !== h) el.style.visibility = h;
  }
}
const cssPx = (root, k, d) => { const v = parseFloat(globalThis.getComputedStyle?.(root)?.getPropertyValue?.(k)); return Number.isFinite(v) ? v : d; };

const setSpot = (feed, spot) => { if (!feed?.dataset) return; if (spot) { if (feed.dataset.liveSpot !== spot) feed.dataset.liveSpot = spot; } else if (feed.dataset.liveSpot) delete feed.dataset.liveSpot; };
/**
 * (fix-host-bar-desktop-overlap-1223, D-fix-notice-band-lag-1222-5) The notices' cap, brought up to the foot of the last
 * notice that stands whole under it: `ends` each notice's foot from the column's top (px, in order). A cap between two
 * feet cut the next notice where it fell — at 1024 × 768 with the bar up the third notice showed 75 of its 103 px, its
 * last line a 3 px strip under the one above. The notices under the cap are still reached by scrolling the column and
 * in More → Notifications. `cap` itself when not even the first stands whole (one notice, cut: it scrolls inside) or
 * when all do. Pure.
 */
export function wholeCap(cap, ends) {
  const whole = ends.filter(e => e <= cap);
  return whole.length && whole.length < ends.length ? Math.ceil(Math.max(...whole)) : cap;
}
// (offsetTop / offsetHeight: the column is each notice's offset parent, and a notice sliding in or out — a transform —
//  keeps its place in them)
const noticeEnds = feed => [...(feed.children ?? [])].filter(c => Number.isFinite(c.offsetTop) && c.offsetHeight > 0).map(c => c.offsetTop + c.offsetHeight);
const setCap = (feed, cap0) => {
  if (!feed) return;
  const cap = cap0 === null ? null : wholeCap(cap0, noticeEnds(feed));
  if (cap === null) { if (feed.dataset.liveCap) { feed.style.maxHeight = ''; feed.style.overflowY = ''; delete feed.dataset.liveCap; } return; }
  const v = `${cap}px`; if (feed.style.maxHeight !== v) { feed.style.maxHeight = v; feed.style.overflowY = 'auto'; } feed.dataset.liveCap = '1';
};
const setPx = k => (feed, px) => { if (!feed?.style) return; const v = px === null ? '' : `${px}px`; if (feed.style[k] !== v) feed.style[k] = v; };
const setTop = setPx('top'), setRight = setPx('right'), setWidth = setPx('width');
/**
 * (v1-fix-li LI-8) The foot of what stands at the top left under the top bar: the search button and, on a local test
 * world, the folded "About this test world" line under it (flocalplay.css `#local-play-session[data-fold="folded"]`).
 * The left column and the notices start under both: the column and the notices lay over the note. `fallback` when none.
 */
function underOf(doc, fallback = 60) {
  const sb = doc.getElementById('search-btn'), note = doc.getElementById('local-play-session');
  let under = shown(sb) ? sb.getBoundingClientRect().bottom : fallback;
  if (note?.dataset?.fold === 'folded' && shown(note)) { const r = note.getBoundingClientRect(); if (r.left <= CORNER_LEFT) under = Math.max(under, r.bottom); }
  return under;
}

/** One pass: the classes and the corner's lengths, from what stands on the page now. */
export function fitLive(doc = globalThis.document) {
  const win = doc.defaultView ?? globalThis, body = doc.body, root = doc.documentElement;
  if (!body || !root) return;
  const side = !!win.matchMedia?.(SIDEWAYS).matches, narrow = !!win.matchMedia?.('(max-width: 759px)').matches;
  body.classList.toggle('dpl-sideways-ok', side);
  body.classList.toggle('dpl-play', narrow && joined());
  const feed = doc.getElementById('feed');
  const under = underOf(doc);
  const drawerOpen = body.dataset.drawer === 'open' || doc.getElementById('panel')?.dataset.drawer === 'open';
  // (p3-livehud-phone-readability-1225) a village's bar hides the column on a wide screen, and its `--corner-rail` is 0 from
  //  then on: written before the measuring, for the column's foot stands on it there (frontier.css). Written after it (below)
  //  the cap was measured from the foot the column was leaving, and for a frame "While you wait" stood over the search
  //  button (1440 × 900 EN: its top at y 81, the button's foot at 100; 1024 × 768: y 74)
  if (!side && (win.innerWidth ?? 0) >= CORNER_MIN_W && !shown(doc.getElementById('rail'))) setVar(root, '--corner-rail', '0px');
  // (fix-sideways-wait-column-1223: the column's top on a phone held sideways, for the stylesheet — set before the measuring,
  //  which reads the column's foot — and what the measuring found)
  setVar(root, '--live-under', side && !narrow ? `${Math.ceil(under + GAP)}px` : null);
  const fits = railFit(doc.getElementById('rail'), under, narrow, side, drawerOpen);
  const pop = doc.getElementById('hand-pop');
  const mark = waitMark({ side, narrow, hand: body.dataset.hand, fits, card: pop?.dataset?.mode === 'card' && laidOut(pop) });
  if (mark === null) { if (body.dataset.liveWait) delete body.dataset.liveWait; } else if (body.dataset.liveWait !== mark) body.dataset.liveWait = mark;
  const vh = win.innerHeight;
  if (side || (win.innerWidth ?? 0) < CORNER_MIN_W) {
    setVar(root, '--corner-rail', null); setVar(root, '--corner-feed-bottom', null); setWidth(feed, null);
    if (side && !narrow) {
      // (LI-4) one notice under the dial, as high as the room down to the village bar, the dock, or a map key or the
      // minimap in its columns (the World key stands under its right end at 844 × 390); it scrolls inside
      // (v1-fix-li-2 D-3, Q-FLI2-1 ★) while a milestone's line stands under the dial ('line'): there is no room for a
      // notice between the line and the village bar (59 px at 844 × 390) and the line's band (uplift.css) dropped the one
      // notice to y 240, behind the bar. It keeps its place under the dial, over the line (holeLine) — the order's own
      // status alone (a refusal says what to do again); the others wait for the line to leave (12 s), as behind a sheet
      const spot = sideSpot(drawerOpen, laidOut(doc.getElementById('mile-banner')));
      setSpot(feed, spot);
      const here = spot === 'side' || spot === 'line';
      // (…and under the page's own banners — the stale read, an error line: frontier.css `.banner`, z 45 — which stand
      //  across the middle there: an error line lay over the notice's words)
      const ban = boxes(doc, '#stale-banner, #error-line').map(r => r.bottom);
      // (D-3: its own top always — a line hidden behind an open card, frontier.css LP14-13, still moved it by uplift.css)
      const dial = cssPx(root, '--strip', 52) + cssPx(root, '--dial', 84), at = y => Math.ceil(Math.max(y, ...ban.map(b => b + GAP)));
      const base = at(dial + cssPx(root, '--edge', 12)), least = spot === 'line' ? base : at(dial - 20);   // (the bell ends 25 px above that sum; a milestone's line keeps its title)
      // (…and left of the map's keys and the minimap: the World key stands at x 559–660 at 844 × 390)
      const keys = boxes(doc, '.map-tools > *, .minimap, .lenses').map(r => r.left).filter(x => x > (win.innerWidth ?? 0) / 2);
      setRight(feed, here && keys.length ? Math.ceil((win.innerWidth ?? 0) - Math.min(...keys) + GAP) : null);
      if (here && shown(feed)) {
        const f = feed.getBoundingClientRect();
        const below = boxes(doc, '.hand:not([hidden]), .tabs').filter(r => r.top >= least && r.left < f.right && r.right > f.left);
        const foot = Math.min(vh - GAP, ...below.map(r => r.top)), top = sideTop(base, least, foot, noticeEnds(feed)[0] ?? 0);
        setTop(feed, top); setCap(feed, sideCap(foot - top));
      } else { setTop(feed, here ? base : null); setCap(feed, null); }
      holeLine(doc, feed, spot === 'line');
    } else { setSpot(feed, null); setCap(feed, null); setTop(feed, null); setRight(feed, null); holeLine(doc, feed, false); }
    lineToasts(doc);
    return;
  }
  setRight(feed, null); holeLine(doc, feed, false);
  const rail = doc.getElementById('rail');
  setVar(root, '--corner-rail', `${shown(rail) ? Math.ceil(rail.getBoundingClientRect().height) : 0}px`);
  const panel = doc.getElementById('panel');
  const sheet = panel?.dataset.drawer === 'open' && panel.dataset.doc !== 'wide' && panel.dataset.doc !== 'stage' && body.dataset.doc !== 'wide' && body.dataset.doc !== 'stage';
  const strip = boxes(doc, '.tabs')[0];
  const top = stackTop([...boxes(doc, '#rail, #rail > *, .tabs'), ...boxes(doc, '.hand:not([hidden])').map(b => barBox(b, strip)), ...(sheet ? boxes(doc, '#panel') : [])], vh);
  const { bottom, cap } = feedPlace(top, vh, under);
  setVar(root, '--corner-feed-bottom', `${bottom}px`);
  const spot = feedSpot(top, vh, under, (feed && noticeEnds(feed)[0]) || 0);
  setSpot(feed, spot === 'top' ? 'top' : null);
  if (spot === 'top' && shown(feed)) {
    // (LI-6) the right column: from under the top bar down to the map's keys, the lens row and the minimap
    const keys = Math.min(vh - GAP, ...boxes(doc, '.lenses, .map-tools, .minimap').filter(r => r.left > (win.innerWidth ?? 0) / 2).map(r => r.top));
    // (D-1 / D-2: under a banner only where it stands across the column; above an open card of the bar, or beside it)
    setWidth(feed, null);
    const col = feed.getBoundingClientRect();
    const card = boxes(doc, '#hand-pop[data-mode="card"]')[0];
    const p = topPlace(Math.ceil(cssPx(root, '--strip', 52) + cssPx(root, '--edge', 12)), col, boxes(doc, '#mile-banner, #stale-banner, #error-line'), keys, card, feed.scrollHeight);
    setTop(feed, p.top);
    setCap(feed, p.cap);
    setWidth(feed, p.aside ? feedAside(col, card) : null);
  } else { setTop(feed, null); setWidth(feed, null); setCap(feed, spot === 'top' ? null : cap); }
}
/**
 * (D-1) When an open card of the bar starts too high to leave one notice above it, the right column narrows to the room
 * right of the card (`col` the column's box, its right edge kept), at least ASIDE_MIN px; `null` (as it was) when narrower.
 */
export const ASIDE_MIN = 240;
export function feedAside(col, card) {
  const w = Math.floor(col.right - card.right - GAP);
  return w >= ASIDE_MIN && w < col.right - col.left ? w : null;
}

/**
 * (v1-fix-li LI-12) The title's entrance (frontier.css `intro-rise`, its last part ends 3.2 s in) plays once per showing:
 * after it the title is marked `data-played`, and a language switch — which writes the title's words anew — shows them at
 * once instead of fading the leaders and the button out for ~1 s and in again. A title shown again (More → the title)
 * plays it again: the mark goes while the title is hidden. ENTRANCE_MS: the latest part's delay + length, and a margin.
 */
export const ENTRANCE_MS = 3400;
const titleSeen = { since: 0 };
export function markPlayed(doc, now = Date.now()) {
  const intro = doc.getElementById('intro');
  if (!intro?.dataset) return;
  if (intro.hidden) { titleSeen.since = 0; if (intro.dataset.played) delete intro.dataset.played; return; }
  if (!titleSeen.since) titleSeen.since = now;
  if (!intro.dataset.played && now - titleSeen.since >= ENTRANCE_MS) intro.dataset.played = '1';
}

let started = null;
/** Once per page (app.mjs, the live page only). */
export function startLiveHud(doc = globalThis.document) {
  if (!doc?.body || started === doc) return;
  started = doc;
  startPhoneLines(doc);
  const win = doc.defaultView ?? globalThis;
  let queued = false;
  // (v1-fix-li-2 D-3: the milestone's line — made by app.mjs on its first showing — is watched too, once it exists: the
  //  pass that cuts it open for the order's status comes with it, not up to a second later)
  // (v1-polish-1220 A8) …and what hides the line by its visibility (frontier.css): the turn's banner in #bell-toll
  //  (fix-lp87 LP87-9, ~1.6 s) and an open card of the bar (#hand-pop). The line came back over the order's status and
  //  stood there, uncut, up to a second (the slow pass) after the turn's banner ended
  let mo = null, waitMo = null, noteRo = null;
  const seen = new Map();
  const watchLine = () => {
    for (const [id, attributeFilter] of [['mile-banner', ['hidden']], ['bell-toll', ['hidden', 'class']], ['hand-pop', ['hidden', 'data-mode']]]) {
      const el = doc.getElementById(id);
      if (mo && el && seen.get(id) !== el) {
        seen.set(id, el); mo.observe(el, { attributes: true, attributeFilter });
        // (fix-notice-band-lag-1222) …and a pass when the line's entrance ends: what was cut or placed during its rise
        if (id === 'mile-banner') el.addEventListener?.('animationend', ask);
      }
    }
  };
  const watchWait = () => {
    for (const [id, attributeFilter] of [['hand-pop', ['hidden', 'data-mode']], ['local-play-session', ['hidden', 'data-fold']]]) {
      const el = doc.getElementById(id);
      if (waitMo && el && seen.get(`wait:${id}`) !== el) { seen.set(`wait:${id}`, el); waitMo.observe(el, { attributes: true, attributeFilter }); }
    }
    // (fix-local-note-tab-jump-1223) …and the note's own box (noteRo, below)
    const note = doc.getElementById('local-play-session');
    if (noteRo && note && seen.get('size:local-play-session') !== note) { seen.set('size:local-play-session', note); noteRo.observe(note); }
  };
  const ask = () => { if (queued) return; queued = true; (win.requestAnimationFrame ?? (f => setTimeout(f, 16)))(() => { queued = false; fitLive(doc); markPlayed(doc); watchLine(); watchWait(); }); };
  win.addEventListener?.('resize', ask);
  win.addEventListener?.('orientationchange', ask);
  if (globalThis.MutationObserver) {
    // (fix-notice-band-lag-1222) what shows or hides the milestone's line — its own `hidden`, its making, the turn's
    //  banner — is answered in the same frame, before it is painted (the page writes these inside an animation frame: a
    //  pass asked for the next one left the line over the notices for a frame); a frame's pass follows as for the rest
    const lineChange = r => r.target?.id === 'mile-banner' || r.target?.id === 'bell-toll' || (r.type === 'childList' && [...(r.addedNodes ?? [])].some(isLine));
    // (fix-sideways-wait-column-1223) "While you wait" on a phone held sideways (waitMark): the village bar going up or
    //  down (`data-hand` on the body), a card of the bar opening or closing, and the local test world's note folding (the
    //  column starts under it; it is mounted after this) are answered the same way, by an observer of their own — the
    //  frame after the bar went up, or after a card closed, showed it where the last pass had measured it
    waitMo = new MutationObserver(() => { fitLive(doc); ask(); });
    mo = new MutationObserver(recs => { if (recs?.some?.(lineChange)) { watchLine(); fitLive(doc); } ask(); });
    // (fix-notice-band-lag-1222: `childList` — the milestone's line is a body child app.mjs makes on its first showing;
    //  nothing announced it, and the notices stood under it until the slow pass, up to a second)
    mo.observe(doc.body, { childList: true, attributes: true, attributeFilter: ['data-drawer', 'data-doc', 'class'] });
    waitMo.observe(doc.body, { attributes: true, attributeFilter: ['data-hand'] });
    for (const id of ['feed', 'panel', 'rail', 'hand']) { const el = doc.getElementById(id); if (el) mo.observe(el, { childList: true, attributes: true, attributeFilter: ['hidden', 'data-drawer', 'data-doc', 'data-sheet', 'class'] }); }
  }
  // (fix-local-note-tab-jump-1223, D-fix-sideways-wait-column-1223-4) the local test world's folded note changes its height
  //  with no mark of its own changing: at 1024 × 768 an opening sheet narrows it (flocalplay.css, 760–1279 px: 340 → 244
  //  px wide) and its words wrap to one more line, 116–209 → 116–226. The column starts under it (underOf), but the pass
  //  that measures it was only asked for the next frame (`data-drawer`, above): for one painted frame the "While you
  //  wait" tab (218) stood 8 px into the note, and a frame late again when the sheet closed. An observer of the note's box
  //  runs after the frame's layout and before its paint: the pass is made there, in the frame the note changes in
  if (globalThis.ResizeObserver) noteRo = new ResizeObserver(() => { fitLive(doc); ask(); });
  watchWait();
  watchLine();
  if (globalThis.ResizeObserver) { const ro = new ResizeObserver(ask); for (const sel of ['#rail', '.hand', '#panel', '.tabs']) { const el = doc.querySelector(sel); if (el) ro.observe(el); } }
  // (a slow pass too: the village (dpl-play) comes with the viewer's record, which no element above announces)
  setInterval(ask, 1000);
  fitLive(doc);
}

// (the live page's own tag; never in the demo — and a page the demo's world script made, __wyllsDemo, is left alone anyway)
if (globalThis.document && !globalThis.__wyllsDemo) startLiveHud();
