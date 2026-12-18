// The walletless demo on a phone, DURING PLAY (phone-play, owner r0ze 2026-12-11 02:02 Q-LP89-1 (a) / Q-LP89-2 (a); 03:26
// Q-PP-1..4 (a)): the one-row goal strip's CSS, the rival line as one clipped line, the one-line notices that leave by
// themselves, the sideways one-row bars, the March card's camp rows. A chunk of its own (owner Q-LP87-4 (a): the first
// load's budget): phonelayout.mjs imports it only where the phone layout stands (759 px wide and narrower), never on a
// desktop. Layout only: nothing is saved, nothing is sent.
import { lang } from '../../../permutation-server/web/lang.mjs';
import { FS as PAGE_FS } from '../../../permutation-server/web/frontier/fstate.mjs';
import { tileHex, hexDistance } from '../../../permutation-server/web/frontier/fgeo.mjs';
import { SIDEWAYS, SIDE_SHEET, TEXT as PL_TEXT } from './phonelayout.mjs';

/** The chunk's own words (the March card's camp rows), English and Japanese. */
export const TEXT = {
  en: { camp: 'Barbarian camp', defending: n => `${n} defending` },
  ja: { camp: '蛮族の野営地', defending: n => `守り ${n}` },
};
const L = () => (lang() === 'en' ? 'en' : 'ja');
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const narrow = () => !!globalThis.matchMedia?.('(max-width: 759px)').matches;
// (phone-play, owner r0ze 2026-12-11 02:02 Q-LP89-1 (a): "on phones the goal strip stays 1 row during play, notices show as
// 1-line toast auto-hiding after ~4s (kept in bell), sideways village bar = 1 row"; loop-play89 LP89-4: the title + two
// progress rows + the rival line, one notice and the village bar left ~155 px of map at 390x844, 40–95 px at 667x375.)
// The folded card during play — from Join to the result (goalhud.mjs playFoldNext: dg-play-fold) — is Join's one-line
// strip (above): flag + progress + Show, the title dropped; the race line stays under it (Q-LP46-1 (a)). Show, or a tap on
// the progress, opens the card; Fold folds it back to the strip.
// a notice during play: ONE line — its mark, its sentence (ending in "…"), its × — for LINE_MS, then it leaves by itself
// (lineToasts below; it stays in More → Notifications). A tap on the line shows the whole card (its "View" …) and it no
// longer leaves by itself. The order's own status, a refusal and a read's progress keep their cards (lineRule 'asis').
// (Q-LP89-2 (a) "2–3 nearest": on a screen 940 px high and lower — every phone: 360x640, 390x844, 430x932, one held
// sideways — the March card lists the TWO nearest camps, so the map and the own village still show above the card,
// Q-LP36-1 (a): with three the card was 325 px high and its top lay on the village (390x844: 6 of 25 points of it in
// sight; 430x932: 12–16); three on a taller window with the phone layout — a small tablet upright, a zoomed desktop)
// (WCAG 2.2 SC 2.3.3 / the page's own calm mode: with reduced motion the line neither slides in nor out)
// sideways during play (the sheet layout, 667x375 …): the village bar is ONE row of buttons — icon and word, 44 px; the
// figures, the reasons and the note are in each button's card — as in the first look (frontier.css body.opening-low,
// Q-FO-1 (a)), now for the whole game
// (Q-PP-1 (a), owner r0ze 2026-12-11 03:26: "Keep rival line in sight as ONE clipped line ending in "…"; tap shows it
// whole" — on phones only, over the older shape of Q-LP46-1 (a) there (two or three lines upright, a two-line clamp
// sideways): under the one-row strip the race line is ONE line; a tap on it (or the keyboard's focus in the card) shows it
// whole, a second tap clips it again — RACE_FULL on <body>, so the card's redraws keep it; sideways the tap is the page's
// own sideFull, Q-TP-3 (b). The OPEN card's race line is whole, as before.)
// (Q-R707-1 (a): sideways, the council line under that strip is the FULL text — goalhud raceHtml's .dg-race-full, turns
// left included — as one clipped line ending in "…", not fix-lp69's short words. The tap (dpl-full-race) or the keyboard's
// focus shows that full text. The short words stay on the open card's two-line clamp.)
// (Q-PP-3 (a), owner r0ze 2026-12-11 03:26: sideways at rest the bottom plate too is ONE row — the village's name (its
// "attack may come" mark stays; the nation line, the clock and the survey count are in the Village tab) and the guide's
// row beside it — where it was the name, two small lines and the guide row under them, 150 px: loop-play89 LP89-4's
// "after the first look the village bar stands at y 172".)
const PLAY_CSS = `
@media (max-width: 759px){
#demo-goal.dg-play-fold header>span:not(.dg-pill){display:none}
#demo-goal.dg-play-fold header .dg-pill{margin-left:0;flex:1 1 auto;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;cursor:pointer}
#demo-goal.dg-play-fold .dg-race{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;cursor:pointer}
body.dpl-race-full #demo-goal.dg-play-fold .dg-race,#demo-goal.dg-play-fold:has(:focus-visible) .dg-race{white-space:normal;overflow:visible}
body.dpl-sideways-ok #demo-goal.dg-play-fold .dg-race{display:block;-webkit-line-clamp:unset;-webkit-box-orient:unset;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
body.dpl-sideways-ok #demo-goal.dg-play-fold .dg-race>.dg-race-full{display:inline}
body.dpl-sideways-ok #demo-goal.dg-play-fold .dg-race>.dg-race-side{display:none}
body.dpl-sideways-ok.dpl-full-race #demo-goal.dg-play-fold{width:calc(100vw - 153px)}
body.dpl-sideways-ok.dpl-full-race #demo-goal.dg-play-fold .dg-race,body.dpl-sideways-ok #demo-goal.dg-play-fold:has(:focus-visible) .dg-race{white-space:normal;overflow:visible;text-overflow:clip;overflow-wrap:anywhere}
body.dpl-play #feed>.toast[data-dpl-line]{grid-template-columns:auto minmax(0,1fr) auto;align-items:center;gap:0 8px;padding:2px 4px 2px 8px;cursor:pointer}
body.dpl-play #feed>.toast[data-dpl-line] .toast-icon{width:24px;height:24px}
body.dpl-play #feed>.toast[data-dpl-line] .toast-icon .ic{width:14px;height:14px}
body.dpl-play #feed>.toast[data-dpl-line] .toast-face,body.dpl-play #feed>.toast[data-dpl-line] .toast-face .leader{width:26px;height:26px;margin:0}
body.dpl-play #feed>.toast[data-dpl-line] .toast-text{display:block;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
body.dpl-play #feed>.toast[data-dpl-line] :is(.toast-kind,.toast-acts,.turn-acts,.turn-ic){display:none}
body.dpl-play #feed>.toast[data-dpl-line] .toast-x{margin:0}
body.dpl-play #feed>.toast.turn-strip[data-dpl-line] .toast-text{display:none}
body.dpl-play #feed>.toast.turn-strip[data-dpl-line] .turn-rows{grid-column:2;grid-row:1;display:block;min-width:0;margin:0;padding:0;border:0;list-style:none;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
body.dpl-play #feed>.toast.turn-strip[data-dpl-line] :is(.turn-row,.turn-text){display:inline;margin:0;padding:0;border:0;background:none}
body.dpl-play #feed>.toast.turn-strip[data-dpl-line] .turn-row+.turn-row::before{content:" · "}
}
@media (max-width: 759px) and (max-height: 940px){
.hand-pop .dpl-camps-list li:nth-child(n+3){display:none}
}
@media (max-width: 759px) and (prefers-reduced-motion: reduce){
body.dpl-play #feed>.toast{animation:none;transition:none}
body.dpl-play #feed>.toast.leaving{transform:none}
}
@media ${SIDE_SHEET}{
body.dpl-play.dpl-sideways-ok .hand :is(.hand-fig,.hand-why),body.dpl-play.dpl-sideways-ok .hand .hand-note{display:none}
body.dpl-play.dpl-sideways-ok .hand .hand-btn{grid-template-columns:22px auto;grid-template-rows:auto;justify-items:start;justify-content:center;align-content:center;align-items:center;column-gap:6px;min-height:44px;padding:2px 4px}
body.dpl-play.dpl-sideways-ok #panel[data-drawer="closed"][data-sheet="peek"] #panel-body:has(>.plate>.plate-main){display:grid;grid-template-columns:minmax(0,auto) minmax(0,1fr);align-items:center;column-gap:8px;padding-bottom:4px}
body.dpl-play.dpl-sideways-ok #panel[data-drawer="closed"][data-sheet="peek"] #panel-body:has(>.plate>.plate-main)>*{grid-column:1/-1;min-width:0}
body.dpl-play.dpl-sideways-ok #panel[data-drawer="closed"][data-sheet="peek"] #panel-body:has(>.plate>.plate-main)>.plate{grid-column:1}
body.dpl-play.dpl-sideways-ok #panel[data-drawer="closed"][data-sheet="peek"] #panel-body:has(>.plate>.plate-main)>.plate+.next-row{grid-column:2;margin:0}
body.dpl-play.dpl-sideways-ok #panel[data-drawer="closed"][data-sheet="peek"] #panel-body>.plate>.plate-main :is(.plate-sub,.plate-clock,.plate-survey){display:none}
body.dpl-play.dpl-sideways-ok #panel[data-drawer="closed"][data-sheet="peek"] #panel-body>.plate>.plate-main{min-height:44px}
}
`;

let startedOn = null;
/** Once per page (phonelayout.mjs loadPhonePlay): the style and the taps. */
export function startPhonePlay(doc = globalThis.document) {
  if (!doc?.head || startedOn === doc) return;
  startedOn = doc;
  const style = doc.createElement('style');
  style.id = 'demo-phone-play-style'; style.textContent = PLAY_CSS;
  doc.head.appendChild(style);
  // (Q-LP89-1 (a)) a tap on the play strip's progress shows the card, as Show does
  doc.addEventListener('click', e => { const b = playShow(e.target, doc); if (b) b.click(); });
  // (Q-PP-1 (a)) a tap on the strip's one-line race line shows it whole / clips it again
  doc.addEventListener('click', e => { if (raceTap(e.target, doc)) doc.body.classList.toggle(RACE_FULL); }, true);
  // (Q-LP89-1 (a)) a tap on a one-line notice shows its whole card; it then stays until closed
  doc.addEventListener('click', e => { if (lineTap(e.target)) lineToasts(doc); }, true);
  // (and so does the keyboard's focus coming into it — Tab reaches its × —: its "View" is then a Tab away, and a card
  //  that holds the focus is never taken away; WCAG 2.2 SC 2.1.1 Keyboard, SC 2.2.1 Timing Adjustable)
  doc.addEventListener('focusin', e => { if (e.target?.matches?.(':focus-visible') && lineTap(e.target, true)) lineToasts(doc); }, true);
  lineToasts(doc);
}
/**
 * (phone-play, owner Q-LP89-1 (a)) A tap on the progress of the play strip (goalhud.mjs dg-play-fold) → the card's Show
 * button, or null. Not on a phone held sideways after "Continue sideways anyway": there a tap on the clipped line shows it
 * whole (sideFull, owner Q-TP-3 (b)); Show itself opens the card.
 */
export function playShow(target, doc = globalThis.document) {
  if (!target?.closest?.('#demo-goal.dg-play-fold.folded header .dg-pill')) return null;
  if (doc?.body?.classList?.contains?.('dpl-sideways-ok') && globalThis.matchMedia?.(SIDEWAYS).matches) return null;
  return doc.querySelector('#demo-goal [data-dg="fold"]');
}
/** (Q-PP-1 (a)) The <body> class that shows the play strip's race line whole (upright; sideways: phonelayout.mjs SIDE_FULL.race). */
export const RACE_FULL = 'dpl-race-full';
/** (Q-PP-1 (a)) Whether a tap at `target` is on the play strip's clipped race line, upright (sideways the page's own sideFull toggles it, owner Q-TP-3 (b)). */
export function raceTap(target, doc = globalThis.document) {
  if (!target?.closest?.('#demo-goal.dg-play-fold .dg-race') || target.closest('button, a')) return false;
  return !(doc?.body?.classList?.contains?.('dpl-sideways-ok') && globalThis.matchMedia?.(SIDEWAYS).matches);
}
/** (phone-play, owner Q-LP89-1 (a)) How long a one-line notice stays before it leaves by itself (ms): "~4 s". */
export const LINE_MS = 4000;
/**
 * (phone-play, owner r0ze 2026-12-11 02:02 Q-LP89-1 (a)) What a card of the map's stack (#feed, app.mjs renderFeed: `key`
 * its data-key) is on a phone during play:
 *   'asis'  as the page shows it, for as long as the page keeps it — the order in hand (`tx`: on its way, done, REFUSED —
 *           role="alert", it says what to do again and must be read; WCAG 2.2 SC 2.2.1 Timing Adjustable: no time limit is
 *           put on a message that asks for an action), a replay's read (`replay`), and a notice that carries an answer of
 *           its own (`item`: the away summary's "Seen", a prototype banner's "Send a host", a standing alarm)
 *   'stay'  ONE line that stays (Q-PP-2 (a)): a warning with a deadline, below
 *   'line'  ONE line that leaves by itself after LINE_MS: the turn's card (`turn:…`) and every other notice (`n:…`). It is
 *           not lost: More → Notifications (the bell's list) keeps it, the polite live region has said it (app.mjs sayFeed).
 * Pure.
 */
export function lineRule(key, item = null) {
  const k = String(key ?? '');
  if (k.startsWith('turn:')) return 'line';
  if (!k.startsWith('n:')) return 'asis';
  if (item && (item.kind === 'away' || item.send || item.alarm)) return 'asis';
  // (Q-PP-2 (a), owner r0ze 2026-12-11 03:26: a warning with a deadline — the demo's goal warnings (goalhud.mjs WARNING →
  //  `lead`: your castle attacked or taken, a rival one step from winning …), "an enemy may come" (`incoming`), a village
  //  or land lost (`lost`) — is one line too but does not leave by itself: 'stay', until it is tapped, closed, or its own
  //  life ends (hud/feed.mjs TOAST_MS; a warning told before the result is closed at the result, Q-V373-1 (a)))
  if (item && (item.lead || item.kind === 'incoming' || item.lost)) return 'stay';
  return 'line';
}
/**
 * (phone-play) Whether a one-line notice shown since `since` (ms) leaves now: after LINE_MS, never while it is `open` (the
 * player tapped it: the whole card), nor while `busy` — a pointer rests on it, the keyboard's focus is in it, the notices
 * are held (a march is composed), the page is hidden (WCAG 2.2 SC 2.2.1: the reader can stop the limit; no focus is lost
 * to a card that leaves). `stay`: a rule of 'stay' never leaves by itself. Pure.
 */
export const lineDue = (since, now, { open = false, busy = false, stay = false } = {}) => !open && !busy && !stay && Number.isFinite(since) && now - since >= LINE_MS;
const lineState = { since: new Map(), open: new Set(), timer: null, watching: null };
/** (phone-play) A tap on a one-line notice's words or mark (not its ×) — or, with `focus`, the keyboard's focus on any of its controls: its key is marked open. → whether it was one. */
function lineTap(target, focus = false) {
  const node = target?.closest?.('#feed > .toast[data-dpl-line]');
  if (!node || (!focus && target.closest('button, a'))) return false;
  lineState.open.add(node.dataset.key);
  return true;
}
/** Whether the phone's play rules stand now: goalhud.mjs sets <body class="dpl-play"> from Join on, on a phone — after the
 *  result too (Q-PP-4 (a), owner r0ze 2026-12-11 03:26: "After the result ("Keep looking"): keep the 1-line notices and
 *  sideways 1-row bars too (only goal header changes to judged header)"). */
const playing = doc => narrow() && !!doc.body?.classList.contains('dpl-play');
/**
 * (phone-play, Q-LP89-1 (a)) One pass over the map's stack: each card is marked a line or left as it is (lineRule), the
 * one in sight — a phone shows the first — has its LINE_MS counted, and at its end the card is closed by its own × (the
 * page's feed-dismiss / turn-dismiss: the next notice shows, the list keeps this one). Called when the stack changes,
 * when the card is placed and by its own timer.
 */
export function lineToasts(doc = globalThis.document) {
  const feed = doc.getElementById('feed');
  if (!feed?.children?.[Symbol.iterator]) return;   // (no stack, or a test's stand-in without children)
  if (lineState.watching !== feed && globalThis.MutationObserver && feed.nodeType === 1) { lineState.watching = feed; new MutationObserver(() => lineToasts(doc)).observe(feed, { childList: true }); }
  const on = playing(doc), now = Date.now(), live = new Set();
  const byId = new Map((PAGE_FS.feed ?? []).map(x => [`n:${x.id}`, x]));
  let first = null;
  for (const node of feed.children) {
    const key = node.dataset?.key;
    if (!key || node.classList.contains('leaving')) continue;
    live.add(key);
    const rule = on ? lineRule(key, byId.get(key) ?? null) : 'asis', line = rule !== 'asis' && !lineState.open.has(key);
    if (line !== node.hasAttribute('data-dpl-line')) { if (line) node.setAttribute('data-dpl-line', rule); else node.removeAttribute('data-dpl-line'); }
    else if (line && node.getAttribute('data-dpl-line') !== rule) node.setAttribute('data-dpl-line', rule);
    first ??= node;
  }
  for (const k of [...lineState.since.keys()]) if (!live.has(k) || first?.dataset.key !== k) lineState.since.delete(k);
  for (const k of [...lineState.open]) if (!live.has(k)) lineState.open.delete(k);
  clearTimeout(lineState.timer); lineState.timer = null;
  if (!on || !first?.hasAttribute('data-dpl-line')) return;
  const key = first.dataset.key, busy = feed.hasAttribute('data-dpl-hold') || doc.hidden === true || first.matches?.(':hover') || first.contains(doc.activeElement);
  // (while it is busy its time stands still: it gets its whole LINE_MS again afterwards)
  if (busy || !lineState.since.has(key)) lineState.since.set(key, now);
  if (lineDue(lineState.since.get(key), now, { busy, stay: first.getAttribute('data-dpl-line') === 'stay' })) {
    lineState.since.delete(key);
    first.querySelector('.toast-x')?.click();
    return;
  }
  if (first.getAttribute('data-dpl-line') !== 'stay') lineState.timer = setTimeout(() => lineToasts(doc), busy ? 500 : Math.max(60, LINE_MS - (now - lineState.since.get(key)) + 20));
}

/** (phone-play) The standing camps of the world's camps record (`{v: 1, camps: [{p, q, tile, troops, up}]}`, camphud.mjs markersOf): `[{p, q, tile, troops}]`. Pure. */
export const campsOf = rec => (rec?.v === 1 && Array.isArray(rec.camps) ? rec.camps.filter(c => c && c.up && Number.isInteger(c.p) && Number.isInteger(c.q) && Number.isInteger(c.tile)).map(c => ({ p: c.p, q: c.q, tile: c.tile, troops: Number(c.troops) })) : []);
/** (phone-play) How many camps the March card lists (owner Q-LP89-2 (a): "2–3 nearest"). */
export const CAMPS_MAX = 3;
/** (phone-play) A camp farther than this many tiles is not offered: a march takes at most this many steps (frontier seal.mjs
 *  MAX_PATH_STEPS, mirrored — hud/firstbattle.mjs campInBounds; web-frontier-demo-phone-play.test.mjs pins the two equal). */
export const CAMP_REACH = 32;
/**
 * (phone-play, owner r0ze 2026-12-11 02:02 Q-LP89-2 (a); loop-play89 LP89-5: the phone's March card offered only the
 * unexplored marker, 24 tiles away, and the folded castle row — a newcomer's first gold button sent the host there) The
 * camps a host at `from` (hostPlace) is offered: the CAMPS_MAX nearest by the straight distance in tiles, nearest first,
 * none farther than CAMP_REACH, each `{p, q, tile, troops, away}`. Without `from` there is no distance to order by: none
 * (the castle list then has no distances either). Pure.
 */
export function campRows(camps, from, max = CAMPS_MAX) {
  const a = from ? tileHex(from.p, from.q, from.tile) : null;
  if (!a) return [];
  return (camps ?? []).map((c, i) => { const b = tileHex(c.p, c.q, c.tile); return { ...c, away: b ? hexDistance(a.q, a.r, b.q, b.r) : null, i }; })
    .filter(c => Number.isInteger(c.away) && c.away > 0 && c.away <= CAMP_REACH)
    .sort((x, y) => x.away - y.away || x.i - y.i).slice(0, max).map(({ i, ...c }) => c);
}
/** (phone-play, Q-LP89-2 (a)) The March card's camp rows (HTML): "Barbarian camp · 8 tiles away · 300 defending" and "March here" (the order sheet opens with that camp as its destination). '' without one. Pure. */
export function campsHtml(rows, host) {
  if (!rows?.length) return '';
  const t = TEXT[L()], pt = PL_TEXT[L()];
  return `<ul class="dpl-camps-list" style="list-style:none;margin:0 0 4px;padding:0">${rows.map(c => `<li data-camp="${c.p},${c.q},${c.tile}" data-away="${c.away}" data-troops="${Number.isFinite(c.troops) ? c.troops : ''}"><span>${esc(t.camp)}<small class="dpl-away"> · ${esc(pt.away(c.away))}${Number.isFinite(c.troops) ? ` · ${esc(t.defending(c.troops))}` : ''}</small></span><button type="button" data-act="compose" data-host="${esc(host)}" data-stay="map" data-dpl-camp="${c.p},${c.q},${c.tile}" data-p="${c.p}" data-q="${c.q}" data-tile="${c.tile}">${esc(pt.march)}</button></li>`).join('')}</ul>`;
}
