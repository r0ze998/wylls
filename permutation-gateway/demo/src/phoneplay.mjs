// The walletless demo on a phone, DURING PLAY (phone-play, owner r0ze 2026-12-11 02:02 Q-LP89-1 (a) / Q-LP89-2 (a); 03:26
// Q-PP-1..4 (a)): the one-row goal strip's CSS, the rival line as one clipped line, the one-line notices that leave by
// themselves, the sideways one-row bars, the March card's camp rows. A chunk of its own (owner Q-LP87-4 (a): the first
// load's budget): phonelayout.mjs imports it only where the phone layout stands (759 px wide and narrower), never on a
// desktop. Layout only: nothing is saved, nothing is sent.
import { lang } from '../../../permutation-server/web/lang.mjs';
import { tileHex, hexDistance } from '../../../permutation-server/web/frontier/fgeo.mjs';
import { SIDEWAYS, TEXT as PL_TEXT } from './phonelayout.mjs';
// (v1-live-phone-hud) the one-line notices and the sideways one-row bars are shared with the live shared map: hud/phonelines.mjs
// (the same code, re-exported here for the demo's tests and checks; their CSS is frontier.css's "phone during play" block)
import { startPhoneLines } from '../../../permutation-server/web/frontier/hud/phonelines.mjs';
export { LINE_MS, lineRule, lineDue, lineToasts } from '../../../permutation-server/web/frontier/hud/phonelines.mjs';

/** The chunk's own words (the March card's camp rows), English and Japanese. */
export const TEXT = {
  en: { camp: 'Barbarian camp', defending: n => `${n} defending` },
  ja: { camp: '蛮族の野営地', defending: n => `守り ${n}` },
};
const L = () => (lang() === 'en' ? 'en' : 'ja');
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// (phone-play, owner r0ze 2026-12-11 02:02 Q-LP89-1 (a): "on phones the goal strip stays 1 row during play, notices show as
// 1-line toast auto-hiding after ~4s (kept in bell), sideways village bar = 1 row"; loop-play89 LP89-4: the title + two
// progress rows + the rival line, one notice and the village bar left ~155 px of map at 390x844, 40–95 px at 667x375.)
// The folded card during play — from Join to the result (goalhud.mjs playFoldNext: dg-play-fold) — is Join's one-line
// strip (above): flag + progress + Show, the title dropped; the race line stays under it (Q-LP46-1 (a)). Show, or a tap on
// the progress, opens the card; Fold folds it back to the strip.
// a notice during play: ONE line — its mark, its sentence (ending in "…"), its × — for LINE_MS, then it leaves by itself
// (hud/phonelines.mjs lineToasts; it stays in More → Notifications). A tap on the line shows the whole card (its "View" …) and it no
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
}
@media (max-width: 759px) and (max-height: 940px){
.hand-pop .dpl-camps-list li:nth-child(n+3){display:none}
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
  // (Q-LP89-1 (a)) the one-line notices' taps, focus and first pass (hud/phonelines.mjs, shared with the live page)
  startPhoneLines(doc);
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
