// The walletless demo on a phone (demo-phone-layout, owner r0ze 2026-11-29 12:16): where the notices go while the goal
// card is open (Q-LPP-1), what the host card's "March" does when its cards leave no map to press (Q-LPP-2), and the
// "turn your phone upright" notice on a phone held sideways (Q-V332-1). Bundled into the page (src/page-app.mjs) next to
// the goal card (goalhud.mjs calls placeNotices / phoneMarch from its own placement). Layout only: nothing is saved,
// nothing is sent, the world and its id are untouched.
//
// r0ze gave no choice for Q-LPP-1/2 ("pick by playtest merit, keep it reversible"): the playtest's choice is the ONE
// constant below. Every option stays built in; set a letter back to switch (reports/demo-phone-layout.md has the numbers).
//
//   notices  'a'  the open goal card folds itself when a notice would not fit under it (and opens again when the
//                 notices are gone, unless the player pressed Show/Fold meanwhile)
//            'b'  notices lie over the goal card (they are not pushed under it)
//            'c'  notices go under the card, and the open card is kept short enough that a notice fits above the
//                 bottom plate (the card scrolls inside)
//            whichever is chosen, a notice is never left behind the plate, the village/host card or an open drawer: if
//            it would be, it is lifted to fit, over the goal card if need be (that part is not a choice) — except with an
//            open drawer on an upright phone (fix-lp59-upright, Q-LP59-1 (a)): a notice that would pass the drawer's top
//            lies under the card and under the drawer's head row (its title and ×), over the top of its content, cut above
//            the tabs and scrolling inside — never over the race line or Show/Fold; with the drawer closed and the goal
//            card open on an upright phone (fix-vfl59, Q-VFL59-1 (a)): a column too tall for the room down to the plate
//            begins under the card, is cut above the plate and scrolls inside, never over the race line or Fold — and the
//            same with the card folded (fix-vfl59v, Q-VFL59V-1 (a)): never over its header or Show; and on a
//            phone held sideways (fix-landscape-notice, Q-FLN-1 (a)): with the sheet layout (667x375) the notice lies over
//            the resting sheet's top under the card, with the wide layout (844x390 …) it begins under the card and the
//            column scrolls inside above the screen's foot; neither goes back over the card's race line or Show (fix-loop59:
//            on the sheet layout too a column too tall for the room down to the tabs is cut there and scrolls inside, z
//            above the sheet's); and wherever a drawer is open on a phone (fix-lp66, loop-play66 BREAK-3) the drawer's
//            content moves down under the notice column, so no button of the drawer ("Build" …) is ever under a notice
//   march    'a'  the host card's March on a phone puts the cards away and leaves the map to press, with a strip at the
//                 top ("Press the destination tile" · Zoom out · Back; it said World chart until chart-wording, Q-CW-1:
//                 the demo's regional camera has no world chart, the button zooms out as far as the camera goes)
//            'b'  the March card lists the rival flag castles with "March here" (one press opens the order with that
//                 castle as its destination); pressing a map tile still works
//            'c'  the host card's March on a phone opens the order sheet (the Hosts → March sheet) at once
//            null the page's own March card, unchanged
import { lang } from '../../../permutation-server/web/lang.mjs';
import { CIV_NAMES } from '../../../permutation-server/web/i18n.mjs';
import { FS as PAGE_FS } from '../../../permutation-server/web/frontier/fstate.mjs';
import { tileHex, hexDistance } from '../../../permutation-server/web/frontier/fgeo.mjs';

export const PHONE_LAYOUT = Object.freeze({ notices: 'c', march: 'b' });

/** The strings, English and Japanese. */
export const TEXT = {
  en: {
    upTitle: 'Please turn your phone upright',
    upText: 'The demo is laid out for a phone held upright. Turn it, and the game goes on right where it is.',
    upGo: 'Continue sideways anyway',
    pick: 'Press the destination tile on the map. The flags are the castles.',
    chart: 'Zoom out', back: 'Back',
    castles: 'Or march on a flag castle:',
    // (demo-phone-layout2, owner r0ze 2026-11-30 Q-LP36-1 a: the castle list folded behind one row, so the map shows)
    castlesFold: n => `March on a flag castle (${n})`,
    // (recs-lp41-43, owner Q-LP42-4 (a): the unexplored marker in the March card's quick list — Freeciv's goto list of
    //  destinations, research-path-guidance §7; the flag-castle list's own pattern)
    marker: 'The unexplored marker', markerTake: n => `Take the marker from ${n}`, markerReinforce: 'Reinforce the marker',
    markerStop: (k, n) => `stop ${k} of ${n} on the way`,
    castle: n => `${n}'s castle`, castleOwn: 'Your own flag castle: reinforce it', castleLost: 'Your own flag castle: take it back', march: 'March here',
    away: n => (n === 1 ? '1 tile away' : `${n} tiles away`),
    // (owner r0ze 2026-11-30 14:55 Q-LP39-1 (a) + (b): more than 3 notices came while the order sheet was up)
    heldMany: n => `While you chose: ${n} notices — More → Notifications`,
    close: 'Close',
  },
  ja: {
    upTitle: 'スマートフォンを縦にしてください',
    upText: 'この体験版は、縦に持った画面に合わせてあります。縦にすると、そのまま続きから遊べます。',
    upGo: '横のまま続ける',
    pick: '地図で行き先のマスを押してください。旗が城です。',
    chart: '遠くまで引く', back: '戻る',
    castles: '旗の城へ進軍する：',
    castlesFold: n => `旗の城へ進軍する（${n}）`,
    marker: '未踏の印', markerTake: n => `${n}から印を奪う`, markerReinforce: '印の守りを増やす',
    markerStop: (k, n) => `途中の${n}か所のうち${k}つ目`,
    castle: n => `${n}の城`, castleOwn: '自分の旗の城：守りを増やす', castleLost: '自分の旗の城：取り返す', march: 'ここへ進軍',
    away: n => `${n} マス先`,
    heldMany: n => `選んでいるあいだに：知らせ ${n} 件 — その他 → お知らせ`,
    close: '閉じる',
  },
};
const T = () => TEXT[lang() === 'en' ? 'en' : 'ja'];
const KEYS = ['Aster', 'Borealis', 'Cinder', 'Dunmar', 'Ember', 'Fjordal'];
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// a phone held sideways: touch, landscape, short. A tablet (768+ px high) and a desktop (a fine pointer) never match.
export const SIDEWAYS = '(orientation: landscape) and (max-height: 500px) and (pointer: coarse)';
/** (fix-loop48) The goal card's top on a phone held sideways (under the top row: search, the demo tag; World stood at its
 *  right end until infinite-zoomout, the room is kept), and the
 *  highest goalhud.mjs fit() may lift it to so that a long race line ends above the resting sheet (the topbar's foot). */
export const SIDE_TOP = 98, SIDE_TOP_MIN = 56;
/** (fix-432b, verify-pr432 HOLD) The same phone with the page's phone layout — the resting sheet at the foot (frontier.css's
 *  breakpoint: 759 px and narrower; 667x375, 740x360, 568x320). The card's sideways place and sideLift belong to it only:
 *  844x390, 852x393, 896x414 have the wide layout (no sheet, the left column) and kept the card over "Start over". */
export const SIDE_SHEET = `${SIDEWAYS} and (max-width: 759px)`;
/** (fix-432b) The same phone with the wide layout (no sheet; the left column — "While you wait", the to-do tab, the plate —
 *  and the map's own buttons at the right): 844x390, 852x393, 896x414. There the card at its wide place (12, 112) had
 *  room for its header only — the race line was cut off under the left column. Sideways it stands right of the column,
 *  under the top row ("Start over", the dial, the lens row), and fit() keeps its foot above the map's controls under it. */
export const SIDE_WIDE = `${SIDEWAYS} and (min-width: 760px)`;
/** (typography-2, owner Q-TP-4 (a)) The screens where the folded goal card is its one-line pill while the sheet is open:
 *  340 px wide and narrower (320 px = a 1280 px window at 400 %, WCAG 1.4.10).
 *  (fix-503, owner Q-VTP2-1 (b), 12-05 15:16) also 360 px wide and narrower — a 360x740 phone, where the folded card took
 *  the Travelers / Relations buttons' place — and 460 px tall and lower — a 1440x900 window at 200 % (720x450), where
 *  the title's last letter and the progress line went under the sheet. The height rule is for a mouse's window
 *  (pointer: fine): a phone held sideways is 360–414 px tall too, and its card keeps its own owner-decided row
 *  (Q-LP46-1 (a) the race line in sight, Q-BHG-1) — owner Q-FIX503-1 (a), 12-05 17:00: kept. */
export const PILL_ONLY = '(max-width: 360px), (max-height: 460px) and (pointer: fine)';
/** (fix-503b, owner Q-FIX503-2 (a), 12-05 18:25) An upright small phone — 375x667 and the like, wider than the pill-only
 *  360 px and up to 740 px tall: with a drawer half open (goalhud.mjs dg-auto-fold: the card folded to its header) the
 *  card's title no longer fits above the drawer with the race line under it — with the 14 px card type the line ended
 *  10 px under the drawer's top on macOS, its middle under it on Linux. In this state only the card drops its title:
 *  flag + progress + Show on one row — one line: the progress ends in "…" when all five paths do not fit, as the
 *  pill-only card does (Q-TP-4) — the race line under it, always in sight (Q-LP46-1 (a)). 390x844 keeps its title.
 *  (fix-503c) Up to 759 px wide: the page's phone layout since bug-hunt-goalhud-1 (#495, SIDE_SHEET), not 700. */
export const UPRIGHT_SMALL = '(orientation: portrait) and (min-width: 361px) and (max-width: 759px) and (max-height: 740px)';
/** (fix-503c, owner Q-VTP4-1 (a), 12-05 21:33) A mouse's window with the phone layout (759 px wide and narrower, #495)
 *  and 460 px tall or lower — 1440x900 at 200 % = 720x450, 1280x800 at 200 % = 640x400. The card's phone place (150 px)
 *  left 24 px above the open village sheet (180 px): the card was away (dg-off), its race line out of sight. While a
 *  drawer is open there after Join (goalhud.mjs sheetFold(): dg-high) the card stands where a phone held sideways has it — under the top
 *  row (SIDE_TOP), right of the map buttons' column, left of where World stood — its one-line pill (PILL_ONLY) and the race line under
 *  it (Q-LP46-1 (a)), so both end above the sheet. A phone held sideways (pointer: coarse) keeps its own rules (SIDE_SHEET). */
export const SHORT_SHEET = '(max-width: 759px) and (max-height: 460px) and (pointer: fine)';
/** (fix-360h, owner Q-BHG-1 (a) / Q-VP495-1 (a)) A phone held sideways that is 365 px high or less (740x360, 720x360,
 *  667x360, 568x320): the card's header ~4 px shorter and the pre-join win rule smaller, nothing else. 375 px and taller
 *  (667x375, 759x375, 720x400, 844x390) never match. */
export const SIDE_SHORT = `${SIDEWAYS} and (max-height: 365px)`;
// (fix-phone-goal-card-cut-1222: the first-load script stood 1,002 bytes under its 4,608 KiB budget. The stylesheet below
//  is shipped as written, comments and all, so its longest notes stand here instead, each under the tag left in its place.)
//  (The others stand under "stylesheet notes" further down: the demo guide names a line of this file by its number,
//  docs/frontier/PLAY-DEMO*.md → uprightFence, so the lines above it keep their count.)
// [fix-360h]
//   (fix-360h, Q-BHG-1 (a): on a 360 px high phone — 740x360 — the sheet begins at 155 px (JA 153) and a TWO-line race line
//   under the 29 px header ended at 156: 1–3 px into the sheet, over its handle. Here the header is 4 px shorter — the Show
//   button 20 px high, the padding 2 px — so the line ends at 152. Q-VP495-1 (a): the pre-join win rule (goalhud.mjs
//   pickLine) was 3 lines in EN over the nation banners (30 px of them showed, 40 needed): here a size smaller and at most
//   two lines)
/** (fix-phone-goal-card-cut-1222) The "more below" strip's height at a capped goal card's foot, px (above the stylesheet that names it: bundled, a later `const` reads as undefined there). */
export const MORE_STRIP = 16;
const CSS = `
#demo-upright{display:none}
/* (fix-flp66, owner Q-FLP66-1 (a)) the castle-only nation's picker line (goalhud.mjs castlePick): the long line upright, the short one (castleOnlyPickSide) on a phone held sideways, where the line is clamped to two lines */
.dg-castle-only>.dg-co-side{display:none}
@media ${SIDEWAYS}{body:not(.dpl-sideways-ok) #demo-upright{display:flex}}
#demo-upright{position:fixed;inset:0;z-index:1000;align-items:center;justify-content:center;padding:16px;background:#12261f;color:#f3ead2;font:var(--t3)/1.45 var(--ui);text-align:center}
#demo-upright .du-card{max-width:520px}
#demo-upright :focus-visible,#dpl-held :focus-visible{outline-color:#f0d48a}
/* (fix-loop43, loop-play43 nit-3: a phone held sideways after "Continue sideways anyway" — 667x375 — left the nation
   banners a ~40 px strip between the sheet's head and the confirm line held to its foot, and the win rule needed a scroll.
   Sideways the six banners stand in one row, the confirm line is one short row beside its button, the head's lines are
   short: the banners, the win rule and the start button are on screen together) */
@media ${SIDEWAYS}{
body.dpl-sideways-ok .panel[data-kind="nation"] #panel-body{padding-top:2px}
body.dpl-sideways-ok .nations-head{margin-bottom:2px}
body.dpl-sideways-ok .nations-head .nh-demo{margin-bottom:2px}
body.dpl-sideways-ok .nations-head p{display:none}
body.dpl-sideways-ok .bn-creed{display:none}
body.dpl-sideways-ok #panel .dg-pickline{margin:0;padding:3px 8px;font-size:12px;line-height:1.25}
body.dpl-sideways-ok .banners{grid-template-columns:repeat(6,minmax(0,1fr));gap:6px;padding-top:9px}
body.dpl-sideways-ok .bn-field{padding-top:16px;padding-bottom:calc(var(--tail) + 2px)}
body.dpl-sideways-ok .nation-confirm{grid-template-columns:minmax(0,1fr) minmax(0,auto);grid-template-areas:'what go' 'note note';align-items:center;gap:0 10px;margin-top:4px;padding:4px 12px calc(4px + env(safe-area-inset-bottom))}
body.dpl-sideways-ok .nation-confirm>.nc-what{grid-area:what}body.dpl-sideways-ok .nation-confirm>.nc-go{grid-area:go}
body.dpl-sideways-ok .nation-confirm>.nc-deadline{grid-area:note;margin:0;font-size:11px;line-height:1.25;text-align:right}
body.dpl-sideways-ok .nation-confirm>.notice{grid-column:1/-1;margin:0;font-size:11px;line-height:1.3}
body.dpl-sideways-ok .nc-what{min-height:0}
body.dpl-sideways-ok .nc-what .nc-pitch{font-size:12px;line-height:1.3;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
/* (fix-lp70, Q-LP70-3 (a): sideways the doctrine's numbers take the flavour line's place, so the strip does not rise over the banners' names) */
body.dpl-sideways-ok .nc-what .nc-pitch:has(+ .nc-bonus){display:none}
body.dpl-sideways-ok .nc-go .nc-btn{min-height:44px;padding-top:4px;padding-bottom:4px}
body.dpl-sideways-ok .dg-castle-only>.dg-co-full{display:none}body.dpl-sideways-ok .dg-castle-only>.dg-co-side{display:inline}
/* typography-2: stylesheet notes */
body.dpl-sideways-ok #panel .dg-pickline{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
body.dpl-sideways-ok .banners{padding-top:18px}
body.dpl-sideways-ok .bn-name{position:relative;z-index:1;justify-self:center;margin:0 -4px;padding:0 4px;border-radius:4px;background:rgba(10,24,20,.86);text-shadow:none}
/* (the leader's hex stood 7 px over the name's top — it paints above the banner's cloth: 36 px, not 44, ends above the name) */
body.dpl-sideways-ok .bn-hex .leader-hex{width:36px;height:36px}
}
@media ${SIDE_SHEET}{
/* fix-loop48: stylesheet notes */
body.dpl-sideways-ok #demo-goal{top:${SIDE_TOP}px;left:58px;width:calc(100vw - 153px);max-width:calc(100vw - 153px)}
}
/* (fix-432b, verify-pr432 HOLD: the rules above were for every phone held sideways; 844x390, 852x393, 896x414 have the
   wide layout — no sheet — and the card went to (58, 56) over "Start over". With the wide layout the card stands right of
   the left column, under the top row, its header the same compact row and the race line under it) */
@media ${SIDE_WIDE}{
body.dpl-sideways-ok #demo-goal{top:${SIDE_TOP}px;left:calc(var(--edge) + var(--plate-w) + 6px);width:calc(100vw - var(--plate-w) - 2 * var(--edge) - 6px);max-width:calc(100vw - var(--plate-w) - 2 * var(--edge) - 6px)}
}
@media ${SIDEWAYS}{
body.dpl-sideways-ok #demo-goal.folded{width:auto}
body.dpl-sideways-ok #demo-goal header{padding:3px 8px;font-size:12px;line-height:1.25}
body.dpl-sideways-ok #demo-goal header>span:not(.dg-pill){flex:0 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
body.dpl-sideways-ok #demo-goal header .dg-pill{white-space:nowrap;min-width:0;overflow:hidden;text-overflow:ellipsis}
body.dpl-sideways-ok #demo-goal header button{min-height:22px;padding:0 7px;flex:none;white-space:nowrap}
/* (recs-lp48, kept on top of fix-432b: the race line a size smaller, so the longer words — "holds 3/3 flag castles",
   「いちばん近いライバル：…」 — fit fix-432b's two lines on the sheet layout and are not cut by its clamp) */
body.dpl-sideways-ok #demo-goal .dg-race{padding:1px 8px;font-size:11px;line-height:1.15}
body.dpl-sideways-ok #demo-goal .dg-reopen{padding:1px 8px;font-size:11px;line-height:1.15}
}
/* (fix-432b, CI on Linux: with the council's "· 会議 0/2" in the pill, JA 667x375 squeezed "ひらく" into two lines, the
   header grew, the lift took the card over "最初から". The header is one row — the pill ends in "…", the button never
   wraps — and the race line at most two lines, so it ends above the sheet without a lift; the lift stays as a fallback,
   never above the top row's controls: sideTop's floor) */
@media ${SIDE_SHEET}{
body.dpl-sideways-ok #demo-goal .dg-race{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
/* (fix-lp69, owner Q-LP69-1 (a), r0ze 2026-12-06 22:05; loop-play69 BREAK-1: a council race line needed three lines and its
   turns left were cut) here the race line says the council in short words — goalhud.mjs raceHtml's .dg-race-side */
body.dpl-sideways-ok #demo-goal .dg-race>.dg-race-full{display:none}body.dpl-sideways-ok #demo-goal .dg-race>.dg-race-side{display:inline}
}
/* (typography-2, owner Q-TP-3 (b), 12-05: sideways the room is the limit, so these lines stay clamped — but a reader's own
   spacing (WCAG 1.4.12) cut their words. A tap on the line shows it whole (sideFull: a class on <body>, so the page's
   redraws keep it; a second tap clamps it again); a keyboard's focus in its block shows it whole as well) */
@media ${SIDEWAYS}{
body.dpl-sideways-ok #panel:is(.dpl-full-pick *) .dg-pickline,body.dpl-sideways-ok #panel:has(.banners :focus-visible) .dg-pickline{display:block;overflow:visible}
body.dpl-sideways-ok .nc-what:is(.dpl-full-pitch *) .nc-pitch,body.dpl-sideways-ok .nation-confirm:has(:focus-visible) .nc-what .nc-pitch{display:block;overflow:visible}
body.dpl-sideways-ok #demo-goal:is(.dpl-full-race *) .dg-race,body.dpl-sideways-ok #demo-goal:has(:focus-visible) .dg-race{display:block;overflow:visible}
body.dpl-sideways-ok #demo-goal:is(.dpl-full-head *) header,body.dpl-sideways-ok #demo-goal:has(:focus-visible) header{flex-wrap:wrap}
body.dpl-sideways-ok #demo-goal:is(.dpl-full-head *) header>span,body.dpl-sideways-ok #demo-goal:has(:focus-visible) header>span{white-space:normal;overflow:visible}
body.dpl-sideways-ok :is(#panel .dg-pickline,.nc-what .nc-pitch,#demo-goal .dg-race,#demo-goal header>span){cursor:pointer}
}
/* typography-2 #2: stylesheet notes */
@media ${UPRIGHT_SMALL}{
#demo-goal.dg-auto-fold header>span:not(.dg-pill){display:none}
#demo-goal.dg-auto-fold header .dg-pill{margin-left:0;flex:1 1 auto;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
}
/* (fix-opening, owner Q-LP86-1 (a), r0ze 2026-12-10 17:58: after Join on a phone the folded card is its one-line strip —
   flag + progress + Show, the title dropped as above — until the player opens it or touches the map (goalhud.mjs
   joinFoldNext); its title rows lay over the village the opening had just framed. The race line stays (Q-LP46-1 (a))) */
@media (max-width: 759px){
#demo-goal.dg-join-fold header>span:not(.dg-pill){display:none}
#demo-goal.dg-join-fold header .dg-pill{margin-left:0;flex:1 1 auto;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
}
@media ${PILL_ONLY}{
body:has(#panel:is([data-sheet="half"],[data-sheet="full"])) #demo-goal.folded{width:auto;max-width:calc(100vw - 16px)}
body:has(#panel:is([data-sheet="half"],[data-sheet="full"])) #demo-goal.folded header>span:not(.dg-pill){display:none}
body:has(#panel:is([data-sheet="half"],[data-sheet="full"])) #demo-goal.folded header .dg-pill{margin-left:0;flex:1 1 auto;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;cursor:pointer}
body:has(#panel:is([data-sheet="half"],[data-sheet="full"])) #demo-goal.folded header button{flex:none;white-space:nowrap}
body:has(#panel:is([data-sheet="half"],[data-sheet="full"])) #demo-goal.folded .dg-race{display:none}
}
/* (fix-503c, owner Q-VTP4-1 (a)) 720x450 / 640x400 (a window at 200 %) with a drawer open: the card under the top row,
   as sideways (SIDE_TOP), its pill and the race line under it, a size smaller (whole: one line at 720 px,
   two at most at 640 px; it ends 20+ px above the sheet; the card's max-height is fit()'s room, so nothing goes under) */
@media ${SHORT_SHEET}{
#demo-goal.dg-high{top:${SIDE_TOP}px;left:58px;max-width:calc(100vw - 153px)}
#demo-goal.dg-high:not(.folded){width:calc(100vw - 153px)}
body:has(#panel) #demo-goal.dg-high.folded:not(.dg-off) .dg-race{display:block;padding:1px 8px;font-size:11px;line-height:1.25}
}
/* fix-360h: stylesheet notes */
@media ${SIDE_SHORT}{
body.dpl-sideways-ok #demo-goal header{padding-top:2px;padding-bottom:2px}
body.dpl-sideways-ok #demo-goal header button{min-height:20px}
body.dpl-sideways-ok #panel .dg-pickline{padding:1px 8px;font-size:11px;line-height:1.15}
}
#demo-upright svg{display:block;margin:0 auto 10px}
#demo-upright h2{margin:0 0 6px;font-size:var(--t4);color:#ffd24d}
#demo-upright p{margin:0 0 14px}
#demo-upright button{min-height:44px;padding:8px 16px;border-radius:8px;border:1px solid rgba(243,234,210,.5);background:none;color:inherit;font:inherit;cursor:pointer}
body.dpl-pick .hand,body.dpl-pick .hand-pop,body.dpl-pick #demo-goal{visibility:hidden!important}
#dpl-pick{position:fixed;left:8px;right:8px;top:96px;z-index:40;display:flex;align-items:center;gap:8px;padding:6px 8px;background:rgba(18,38,34,.94);color:#f3ead2;border:1px solid #c9a24a;border-radius:10px;font:var(--t2)/1.3 var(--ui)}
#dpl-pick p{margin:0;flex:1;min-width:0}
#dpl-pick button{flex:none;min-height:44px;padding:4px 10px;border-radius:8px;border:1px solid rgba(243,234,210,.45);background:none;color:inherit;font:inherit;font-weight:600;cursor:pointer}
#dpl-pick button.primary{background:#c9a24a;color:#1a1408;border-color:#c9a24a}
.hand-pop .dpl-castles{margin:6px 10px 2px;padding:0;list-style:none;font:var(--t2)/1.3 var(--ui)}
.hand-pop .dpl-castles p{margin:0 0 4px;font-weight:600}
.hand-pop .dpl-castles li{display:flex;align-items:center;gap:8px;padding:2px 0}
.hand-pop .dpl-castles li span{flex:1;min-width:0}
.hand-pop .dpl-castles button.dpl-fold{display:flex;align-items:center;justify-content:space-between;gap:8px;width:100%;min-height:44px;padding:4px 10px;border-radius:8px;border:1px solid rgba(201,162,74,.7);background:rgba(201,162,74,.14);color:inherit;font:inherit;font-weight:700;text-align:left;cursor:pointer;touch-action:manipulation}
.hand-pop .dpl-castles button.dpl-fold i{font-style:normal;font-size:16px;line-height:1}
.hand-pop .dpl-castles button.dpl-fold[aria-expanded="true"]{margin-bottom:4px}
.hand-pop .dpl-castles li button{flex:none;min-height:44px;padding:4px 12px;border-radius:8px;border:0;background:#c9a24a;color:#1a1408;font:inherit;font-weight:700;cursor:pointer;touch-action:manipulation}
#demo-goal.dpl-cap:not(.folded){max-height:var(--dpl-cap)!important}
/* fix-phone-goal-card-cut-1222 / fix-goal-card-wide-cut-1223: stylesheet notes (dpl-snap: upright; dpl-fit, dpl-more / dpl-fin: sideways and wide, the same strip) */#demo-goal.dpl-fit:not(.folded){max-height:var(--dpl-fit)!important}#demo-goal.dpl-more:not(.folded){scroll-padding-bottom:${MORE_STRIP + 4}px}#demo-goal.dpl-more.dpl-fin:not(.folded)::after{content:"";background:none;box-shadow:none}
#demo-goal.dpl-cap.dpl-snap:not(.folded){scroll-padding-bottom:${MORE_STRIP + 4}px}
#demo-goal.dpl-more:not(.folded)::after,
#demo-goal.dpl-cap.dpl-snap:not(.folded)::after{content:"\\25BE";position:sticky;bottom:0;z-index:1;display:block;box-sizing:border-box;height:${MORE_STRIP}px;padding-top:3px;font-size:14px;line-height:${MORE_STRIP - 5}px;text-align:center;color:#c9a24a;background:linear-gradient(to bottom,rgba(18,38,34,0),rgb(18,38,34) 1px);box-shadow:0 2px 0 rgb(18,38,34);border-radius:0 0 9px 9px;pointer-events:none}
#demo-goal.dpl-cap.dpl-snap.dpl-end:not(.folded)::after{content:"";background:none;box-shadow:none}
#feed[data-dpl-hold]{visibility:hidden!important}
#panel.dpl-band #panel-body{margin-top:var(--dpl-band)}
#panel.dpl-band{scroll-padding-top:calc(var(--target, 44px) + var(--dpl-band))}
#panel.dpl-band .sheet-handle::after{content:"";position:absolute;left:0;right:0;top:100%;height:var(--dpl-band);background:#19352f;box-shadow:0 1px 0 rgba(240,212,138,.25)}/* p2-w4-console-noise-cleanup (on this line: the demo guide cites lines of this file): an open sheet's handle ends short of the close button (frontier.css, the end); the band under a two-line title still spans the sheet */#panel.dpl-band[data-drawer="open"] .sheet-handle::after{right:calc(-1 * (var(--target, 44px) + 12px))}
#dpl-held{position:fixed;left:8px;right:8px;z-index:41;display:flex;align-items:center;gap:8px;padding:6px 8px;background:rgba(18,38,34,.94);color:#f3ead2;border:1px solid #c9a24a;border-radius:10px;font:var(--t2)/1.3 var(--ui)}
#dpl-held p{margin:0;flex:1;min-width:0}
#dpl-held button{flex:none;min-width:44px;min-height:44px;border-radius:8px;border:1px solid rgba(243,234,210,.45);background:none;color:inherit;font:inherit;cursor:pointer}
.hand-pop.dpl-march .pop-far{display:flex;flex-wrap:wrap;gap:6px;align-items:stretch}
.hand-pop.dpl-march .pop-far>.btn{flex:1 1 130px;min-width:0;margin:0;justify-content:center}
.hand-pop.dpl-march .pop-far>.pop-rule,.hand-pop.dpl-march>.pop-rule{flex-basis:100%;font-size:12px;line-height:1.3}
@media (max-height:700px){.hand-pop.dpl-march .pop-line{font-size:var(--t2);line-height:1.3}.hand-pop.dpl-march .pop-rule{display:none}.hand-pop.dpl-march .pop-far>.btn{min-height:44px;padding-top:4px;padding-bottom:4px}}
body.dpl-marchup .hand{visibility:hidden!important}
body.dpl-marchup .hand-pop.dpl-march[data-mode="card"]{bottom:calc(var(--tabs, 56px) + env(safe-area-inset-bottom) + 6px)!important;max-height:46vh}
body.dpl-marchup .hand-pop.dpl-march>:not(.pop-head):not(.dpl-castles){display:none!important}
`;
const PHONE_SVG = '<svg width="64" height="64" viewBox="0 0 64 64" aria-hidden="true"><rect x="22" y="8" width="20" height="36" rx="3" fill="none" stroke="#ffd24d" stroke-width="3"/><circle cx="32" cy="39" r="1.8" fill="#ffd24d"/><path d="M12 50a22 22 0 0 0 36 4" fill="none" stroke="#f3ead2" stroke-width="2.5"/><path d="M44 49l5 5-7 2" fill="none" stroke="#f3ead2" stroke-width="2.5"/></svg>';

/**
 * (a11y-audit A11Y-1) The upright notice is a modal dialog (role="dialog" aria-modal="true"), but it is shown by the media
 * query alone and left the keyboard behind it: Tab went to the brand, the turn dial, the sound button… every one of them
 * hidden under the notice (WCAG 2.2 SC 2.4.3 Focus Order, SC 2.4.11 Focus Not Obscured (Minimum)). While the notice is
 * shown, the focus is held on its one button, as the WAI-ARIA APG modal dialog pattern does
 * (https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/): it goes there when the notice shows, a Tab or Shift+Tab keeps
 * it there, and a focus() of anything behind the notice is sent back. Not while the load cover stands: the cover fences the
 * keyboard itself until it goes (loadcover.mjs coverFence, #408/#411) — the button takes the focus when the cover goes.
 * No `inert` here: the page sets and clears `inert` on <main> and the tabs itself (app.mjs, the title), and the notice
 * must not clear the page's own. → `{shown, pull}`, or null without a browser window.
 */
/**
 * (room-notice-a11y) A room notice of the online match (matchplay.mjs: out of step, or closed) — an alert dialog over the
 * whole page (z-index above the load cover) that holds the focus itself. The upright notice and the result screen stand
 * down while it stands.
 */
export const ROOM_NOTICE = '#wylls-online [role="alertdialog"]';
export function uprightFence(doc, up, { coverId = 'demo-cover', sideways = SIDEWAYS } = {}) {
  const win = doc?.defaultView;
  if (!win?.getComputedStyle || !win.MutationObserver || !doc.addEventListener) return null;
  const shown = () => up.isConnected && win.getComputedStyle(up).display !== 'none';
  const covered = () => !!doc.getElementById(coverId) || !!doc.querySelector?.(ROOM_NOTICE);
  const go = () => up.querySelector('[data-du="go"]');
  const pull = () => { if (shown() && !covered() && !up.contains(doc.activeElement)) go()?.focus({ preventScroll: true }); };
  doc.addEventListener('focusin', e => { if (!up.contains(e.target)) pull(); }, true);
  doc.addEventListener('keydown', e => { if (e.key === 'Tab' && shown() && !covered()) { e.preventDefault(); go()?.focus({ preventScroll: true }); } }, true);
  win.matchMedia?.(sideways)?.addEventListener?.('change', pull);
  // (the cover going is a change of <body>'s children; the notice's own words rewritten — the language switched — drop the
  //  focused button with them)
  const mo = new win.MutationObserver(pull);
  mo.observe(doc.body, { childList: true });
  mo.observe(up, { childList: true });
  pull();
  return { shown, pull };
}

let started = null;
/**
 * (phone-play-b, owner Q-LP87-4 (a), r0ze 2026-12-10 17:58: the first load's budget) The phone's play rules are not in the
 * first load: phoneplay.mjs is imported when the phone layout stands (a window 759 px wide and narrower — at the start, or
 * when a window is made that narrow) and never on a desktop. Until it has come (a few ms after the page's own start, long
 * before Join), and if its fetch fails, the phone is as it was before the rules: whole notice cards, no camp rows.
 * `phonePlay()` → the chunk or null; `loadPhonePlay(doc)` → a promise of it (null when the fetch failed; asked again at the
 * next call). The chunk starts itself on `doc` (its style, its taps).
 */
let play = null, playP = null;
export const phonePlay = () => play;
export function loadPhonePlay(doc = globalThis.document) {
  return (playP ??= import('./phoneplay.mjs').then(m => { play = m; m.startPhonePlay(doc); return m; }, () => { playP = null; return null; }));
}
/** Once per page: the style, the upright notice and the press handlers of the chosen options. */
/** (typography-2, owner Q-TP-3 (b)) The lines a phone held sideways clamps (two lines or one with "…"), each a key of
 *  the <body> class that shows it whole: the win rule before Join, the nation's pitch in the confirm line, the goal
 *  card's rival line, the card's one-row header (its title and progress pill). */
/** (Q-TP-4) A tap on the pill of a folded card in pill-only mode (PILL_ONLY, the sheet open) → the card's Show button,
 *  or null. */
export function pillShow(target, doc = globalThis.document) {
  if (!target?.closest?.('#demo-goal.folded header .dg-pill') || !globalThis.matchMedia?.(PILL_ONLY).matches) return null;
  const sheet = doc.getElementById('panel')?.dataset.sheet;
  return sheet === 'half' || sheet === 'full' ? doc.querySelector('#demo-goal [data-dg="fold"]') : null;
}
export const SIDE_FULL = { pick: '#panel .dg-pickline', pitch: '.nc-what .nc-pitch', race: '#demo-goal .dg-race', head: '#demo-goal header>span' };
/** The SIDE_FULL key of the clamped line a tap at `target` is on, or null: only after "Continue sideways anyway" on a
 *  phone held sideways (elsewhere these lines are not clamped). */
export function sideFull(target, doc = globalThis.document) {
  if (!target?.closest || !doc?.body?.classList.contains('dpl-sideways-ok') || !globalThis.matchMedia?.(SIDEWAYS).matches) return null;
  for (const [k, sel] of Object.entries(SIDE_FULL)) if (target.closest(sel)) return k;
  return null;
}
export function startPhoneLayout(doc = globalThis.document, choice = PHONE_LAYOUT) {
  if (!doc || started) return started;
  const st = { doc, choice, auto: null, seen: new WeakSet(), castles: [], marker: null, camps: [], castlesAt: 0, castlesOpen: false, pending: null, guideAt: 0, frontier: () => doc.getElementById('frontier') ?? doc.body };
  started = st;
  const style = doc.createElement('style');
  style.id = 'demo-phone-style'; style.textContent = CSS;
  doc.head.appendChild(style);
  // the upright notice: shown by the media query alone (no script decides it); "Continue sideways anyway" lasts until
  // the page is loaded again (nothing is saved)
  const up = doc.createElement('section');
  up.id = 'demo-upright'; up.setAttribute('role', 'dialog'); up.setAttribute('aria-modal', 'true'); up.setAttribute('aria-labelledby', 'demo-upright-title');
  const fillUp = () => { const t = T(); up.innerHTML = `<div class="du-card">${PHONE_SVG}<h2 id="demo-upright-title">${esc(t.upTitle)}</h2><p>${esc(t.upText)}</p><button type="button" data-du="go">${esc(t.upGo)}</button></div>`; up.lang = lang() === 'en' ? 'en' : 'ja'; };
  fillUp();
  doc.body.appendChild(up);
  up.addEventListener('click', e => { if (e.target.closest?.('[data-du="go"]')) doc.body.classList.add('dpl-sideways-ok'); });
  uprightFence(doc, up);
  // (the page's language may be switched: the notice follows it)
  new MutationObserver(() => { if (up.lang !== (lang() === 'en' ? 'en' : 'ja')) fillUp(); }).observe(doc.documentElement, { attributes: true, attributeFilter: ['lang'] });

  // (typography-2, Q-TP-3 (b)) sideways, a tap on a clamped line shows it whole / clamps it again
  doc.addEventListener('click', e => { const k = sideFull(e.target, doc); if (k) doc.body.classList.toggle(`dpl-full-${k}`); }, true);
  // (Q-TP-4) a tap on the pill-only card's pill shows the card
  doc.addEventListener('click', e => { const b = pillShow(e.target, doc); if (b) b.click(); });
  // (phone-play, owner Q-LP89-1 (a) / Q-LP87-4 (a)) the phone's play rules — the strip's and the notices' CSS, the one-line
  //  notices, the camp rows — are a chunk of their own (phoneplay.mjs), asked for only where the phone layout stands
  const mq = globalThis.matchMedia?.('(max-width: 759px)'), wantPlay = () => { if (mq?.matches) loadPhonePlay(doc); };
  mq?.addEventListener?.('change', wantPlay); wantPlay();
  // the goal card's own Show / Fold: the player's choice, an automatic fold is no longer undone
  doc.addEventListener('click', e => { if (e.target.closest?.('#demo-goal [data-dg="fold"]')) st.auto = null; }, true);
  // Q-LPP-2 (c): on a phone, the host card's March opens the order sheet of that host (the Hosts → March sheet)
  doc.addEventListener('click', e => {
    if (!narrow()) return;
    const m = e.target.closest?.('[data-act="hand-march"]');
    if (m && choice.march === 'c' && m.dataset.host && m.getAttribute('aria-disabled') !== 'true') { m.dataset.act = 'compose'; m.dataset.stay = 'map'; }
    const c = e.target.closest?.('[data-dpl-castle], [data-dpl-marker], [data-dpl-camp]');
    if (c) st.pending = { p: c.dataset.p, q: c.dataset.q, tile: c.dataset.tile, at: Date.now() };
    const b = e.target.closest?.('[data-dpl]');
    if (b?.dataset.dpl === 'back') pressAct(doc, '.hand [data-act="hand-march"]');
    if (b?.dataset.dpl === 'chart') pressAct(doc, '.hand-pop [data-act="hand-far"][data-how="chart"]');
    // (Q-LP36-1 a: the folded castle row opens / folds the list; drawn again at once)
    if (b?.dataset.dpl === 'castles') { st.castlesOpen = !st.castlesOpen; phoneMarch(doc); }
    // Q-LP38-2 (a): a press the guide started (the plate's guide row: its Train / Form / Build card), then that card's
    // own order: once the order is taken (the page closes the card — app.mjs handOrder), the hand bar is closed too, so
    // the plate and the guide's next step show again (loop-play38 BREAK-2: on a phone the plate has no box while the
    // hand bar is up, and the guide was lost from step 3 on). A refused order keeps its card: nothing is closed.
    if (e.target.closest?.('.next-guide .next-row-go')) st.guideAt = Date.now();
    else if (e.target.closest?.('[data-act="hand-close"]')) st.guideAt = 0;
    const o = e.target.closest?.(GUIDE_ORDER);
    if (o && o.getAttribute('aria-disabled') !== 'true' && !o.disabled && guideStarted(st.guideAt, Date.now())) { st.guideAt = 0; closeHandAfterOrder(doc); }
  }, true);
  return st;
}
// (bug-hunt-goalhud-1) The page's phone layout — the resting sheet — is frontier.css's `max-width: 759px` (SIDE_SHEET above):
//  this was 700 px, so a 701–759 px phone (740x360 sideways) had the sheet and the card's sideways place but none of the
//  notice rules (placeNotices took the wide branch: a notice lay over the card and the sheet). goalhud.mjs reads the same.
const narrow = () => !!globalThis.matchMedia?.('(max-width: 759px)').matches;
/** The hand card's order buttons a guide press leads to (hud/hand.mjs: Build, Train, Form). */
export const GUIDE_ORDER = '.hand-pop [data-act="build"], .hand-pop [data-act="train"], .hand-pop [data-act="muster"]';
/** How long after the guide's press its card's order still counts as the guide's (ms). */
export const GUIDE_WINDOW_MS = 120_000;
/** Whether an order pressed at `now` follows a guide press at `at` (0: none). Pure. */
export const guideStarted = (at, now) => at > 0 && now - at >= 0 && now - at <= GUIDE_WINDOW_MS;
/**
 * Whether the hand bar may be closed now, after the guide's order: the bar is up (`hand`: body[data-hand]) and its card
 * has gone (`pop`: #hand-pop's data-pop, '' once the page closed it on the order's success). Pure.
 */
export const handDone = (hand, pop) => !!hand && !pop;
/** After the guide's order: wait (≤ 8 s) for the page to take it, then close the hand bar by its own ×. */
function closeHandAfterOrder(doc, until = Date.now() + 8000) {
  const look = () => {
    const pop = doc.getElementById('hand-pop'), hand = doc.body?.dataset?.hand ?? '';
    if (handDone(hand, pop && !pop.hidden ? pop.dataset.pop ?? '' : '')) { pressAct(doc, '.hand [data-act="hand-close"]'); return; }
    if (!hand || Date.now() > until) return;
    setTimeout(look, 150);
  };
  setTimeout(look, 150);
}
const shown = e => !!e && e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden';
/** Press a control of the page (its own click handler runs, as for a tap). */
function pressAct(doc, sel) { const e = doc.querySelector(sel); if (e) e.click(); return !!e; }

/** The top of what stands at the foot of a phone's screen: the plate (the resting sheet) or an open drawer, the village/host card, the tabs.
 *  (fix-landscape-notice) `sheet` false: the resting sheet does not count (sideways, a notice may lie over its top: sideSheet). */
function footTop(doc, sheet = true) {
  let top = globalThis.innerHeight;
  // (on a phone the plate is the page's resting sheet, #panel with its drawer closed: its top counts, open or not)
  const els = doc.querySelectorAll(sheet ? '#panel, #rail > *, .hand, #tabs' : '#rail > *, .hand, #tabs');
  for (const e of els) { if (!shown(e)) continue; const r = e.getBoundingClientRect(); if (r.height > 0 && r.width > 0 && r.top > 120) top = Math.min(top, r.top); }
  return top;
}

/**
 * (fix-loop48, loop-play48 BREAK-1) Where the goal card's top goes so that its race line ends above the resting sheet:
 * `cur` the card's top now, `raceBottom` the race line's foot now, `foot` the sheet's top (screen px). Its sideways place
 * (SIDE_TOP) when the line fits, else lifted by what reaches the sheet, never above SIDE_TOP_MIN (the topbar's foot). Pure.
 */
export const sideTop = (cur, raceBottom, foot, floor = SIDE_TOP_MIN) => (Number.isFinite(cur) && Number.isFinite(raceBottom) && foot > 0
  ? Math.max(floor, Math.min(SIDE_TOP, Math.round(cur - (raceBottom - (foot - 2))))) : SIDE_TOP);
/** (fix-432b) The highest the lift may take the card: SIDE_TOP_MIN, or 4 px under the top row's controls ("Start over",
 *  the dial, the lens row …: `boxes` {l, t, r, b}, only those beginning above SIDE_TOP + 40) that meet its columns. Pure. */
export const rowFloor = (cardL, cardR, boxes) => Math.max(SIDE_TOP_MIN, ...boxes.filter(b => b.t < SIDE_TOP + 40 && b.l < cardR && b.r > cardL).map(b => Math.ceil(b.b) + 4));
/**
 * (fix-loop48) On a phone held sideways (after "Continue sideways anyway"), the goal card's top follows sideTop: a race line
 * of three lines (a long rival and a long path of yours) is lifted over the map's strip instead of going under the sheet.
 * Anywhere else — upright, wide, a sideways phone with the wide layout (SIDE_SHEET: no sheet), the drawer open, no race
 * line — the card keeps its CSS top.
 */
/** (fix-432b) A phone held sideways with the wide layout, after "Continue sideways anyway" (SIDE_WIDE). */
export const sideWide = (doc = globalThis.document) => !!globalThis.matchMedia?.(SIDE_WIDE).matches && !!doc.body?.classList.contains('dpl-sideways-ok');
/**
 * (fix-432b) The card's max-height there: down to the first of the map's controls under it (the map's buttons — zoom and
 * home; the World button is gone from the demo since infinite-zoomout —, the minimap, the tabs) less 8 px — an open card scrolls inside instead of lying on them. `cardTop` its top, `cardL`/`cardR`
 * its left and right, `boxes` those controls' boxes {l, t, r}. At least 40 px (its header). Pure.
 */
export const wideRoom = (cardTop, cardL, cardR, boxes, vh) => {
  const under = boxes.filter(b => b.t > cardTop && b.l < cardR && b.r > cardL).map(b => b.t);
  return Math.max(40, Math.floor(Math.min(vh, ...under) - cardTop - 8));
};
/** wideRoom over the page (the controls' boxes measured now). */
export function sideWideRoom(card, doc = globalThis.document) {
  const c = card.getBoundingClientRect();
  const boxes = [...doc.querySelectorAll('.map-tools > *, #minimap, .minimap, #tabs')].filter(shown).map(e => e.getBoundingClientRect()).filter(r => r.width > 0 && r.height > 0).map(r => ({ l: r.left, t: r.top, r: r.right }));
  return wideRoom(parseFloat(getComputedStyle(card).top) || c.top, c.left, c.right, boxes, globalThis.innerHeight);
}
/** (fix-demo-sideways-goal-card-overlap-1223) The narrowest the card is made beside an open sheet, and the lowest it is kept (its header), px. */
export const WIDE_MIN_W = 180, WIDE_MIN_H = 40;
/**
 * (fix-demo-sideways-goal-card-overlap-1223) The card's room on a phone held sideways with the wide layout, among what stands
 * in its place: `c` {l, t, r} the card at its own width, `boxes` {l, t, r, b} — the strip of marks, the village/host bar and
 * its cards, an open sheet. A box beside the card's first rows (it begins above `c.t + minH` and ends
 * under `c.t`) ends the card 6 px left of it, or sends it away when less than `minW` is left; the first box under the card
 * ends it 8 px above (wideRoom's rule), and under `minH` of room the card is away too. Pure.
 * → { off, w (the card's width when it is narrowed, else 0), room }
 */
export const wideClear = (c, boxes, vh, minW = WIDE_MIN_W, minH = WIDE_MIN_H) => {
  let r = c.r;
  for (const b of boxes) if (b.t < c.t + minH && b.b > c.t && b.l < r && b.r > c.l) r = Math.min(r, b.l - 6);
  if (r - c.l < minW) return { off: true, w: 0, room: 0 };
  const room = Math.floor(Math.min(vh, ...boxes.filter(b => b.t >= c.t + minH && b.l < r && b.r > c.l).map(b => b.t)) - c.t - 8);
  return { off: room < minH, w: r < c.r ? Math.floor(r - c.l) : 0, room };
};
/** What wideClear keeps the card clear of (sideWideFit adds an open sheet; the map's own controls stay sideWideRoom's, for a card opened by hand). */
export const WIDE_CLEAR = '#tabs, .hand, .hand-pop';
/**
 * (fix-demo-sideways-goal-card-overlap-1223) wideClear over the page, for goalhud.mjs fit(): on 812x375 / 844x390 / 896x414
 * the strip of marks stood 6–7 px over the card's foot, and with More open the bar and the sheet lay over the card. The card
 * is measured at its own width (an earlier narrowing taken off, a card that was away brought back and lifted first), then
 * narrowed (inline max-width) or left. `mh`: fit()'s max-height — a card opened by hand (its sideWideRoom), '' at rest (the
 * stylesheet's cap, WIDE_CAP_LESS): never more than the room, never less than the race line. → { off: the card is away (fit(): dg-off), mh }
 */
export function sideWideFit(card, doc = globalThis.document, mh = '') {
  if (card.style.maxWidth) card.style.maxWidth = '';
  if (card.classList.contains('dg-off')) { card.classList.remove('dg-off'); sideLift(card, doc); }
  const c = card.getBoundingClientRect(), vh = globalThis.innerHeight, panel = doc.getElementById('panel');
  const els = [...doc.querySelectorAll(WIDE_CLEAR), ...(panel?.dataset?.drawer === 'open' ? [panel] : [])];
  const boxes = els.filter(shown).map(e => e.getBoundingClientRect()).filter(r => r.width > 0 && r.height > 0).map(r => ({ l: r.left, t: r.top, r: r.right, b: r.bottom }));
  const fit = wideClear({ l: c.left, t: parseFloat(getComputedStyle(card).top) || c.top, r: c.right }, boxes, vh);
  if (fit.off) return { off: true, mh };
  if (fit.w) card.style.maxWidth = `${fit.w}px`;
  // (Q-LP46-1 (a): the race line is never cut — measured after the narrowing, which wraps it; no room for it whole: away)
  const race = card.querySelector('.dg-race') ?? card.querySelector('.dg-reopen');
  const need = race?.getClientRects?.().length ? Math.ceil(race.getBoundingClientRect().bottom - card.getBoundingClientRect().top + 2) : 0;
  if (need > fit.room) { if (fit.w) card.style.maxWidth = ''; return { off: true, mh }; }
  const cap = parseFloat(mh) || vh - WIDE_CAP_LESS;
  const room = Math.min(fit.room, cap);
  if (room === cap && (mh || !fit.w)) return { off: false, mh };
  // (the card at rest — its header and first rows, "Show" opens the rest —, shortened or narrowed here, ends under a whole
  //  row of them, 2 px clear, not through the next one; a card opened by hand has snapWide's strip)
  const whole = mh ? 0 : wholeFootIn(card, room - 2);
  return { off: false, mh: `${Math.max(need, whole >= WIDE_MIN_H ? Math.ceil(whole) + 2 : room)}px` };
}
/**
 * (fix-432b) The card's top on a sideways phone with the wide layout: SIDE_TOP, or under the lowest of the top row's
 * controls above it (`boxes` {l, t, r, b}: "Start over", the dial, the lens row — it stands lower on a taller phone:
 * 84–120 at 896x414) that meet the card's columns `cardL`–`cardR`, + 4 px. Only boxes beginning above SIDE_TOP + 40
 * count (the row, not the map's buttons further down). Pure.
 */
export const wideTop = (cardL, cardR, boxes) => Math.max(SIDE_TOP, rowFloor(cardL, cardR, boxes));
/** The controls wideTop keeps the card under. */
export const WIDE_TOP_ROW = '.sample-reset, .dial, .lens, .lens-toggle, .hud-tl > *';
export function sideLift(card, doc = globalThis.document) {
  const side = !!globalThis.matchMedia?.(SIDE_SHEET).matches && !!doc.body?.classList.contains('dpl-sideways-ok');
  const panel = doc.getElementById('panel'), race = card.querySelector?.('.dg-race') ?? card.querySelector?.('.dg-reopen');
  let top = '';
  const row = () => [...doc.querySelectorAll(WIDE_TOP_ROW)].filter(shown).map(e => e.getBoundingClientRect()).filter(r => r.width > 0 && r.height > 0).map(r => ({ l: r.left, t: r.top, r: r.right, b: r.bottom }));
  if (!side && sideWide(doc)) {
    const c = card.getBoundingClientRect();
    const t = wideTop(c.left, c.right, row());
    if (t !== SIDE_TOP) top = `${t}px`;
  } else if (side && race && race.getClientRects().length && panel && panel.dataset.drawer !== 'open' && panel.getClientRects().length) {
    const c = card.getBoundingClientRect();
    const t = sideTop(c.top, race.getBoundingClientRect().bottom, panel.getBoundingClientRect().top, Math.min(SIDE_TOP, rowFloor(c.left, c.right, row())));
    if (t !== SIDE_TOP) top = `${t}px`;
  }
  if (card.style.top !== top) card.style.top = top;
}

/**
 * Q-LPP-1: where a phone's notices stand while the goal card is up (called from the goal card's placement).
 * `card` is #demo-goal. Wide pages are left as they are.
 */
/**
 * (fix-432b) The notices' margin-top on a sideways phone with the wide layout: under the card (+ 6 px) where the two would
 * meet, but never past the screen's foot (8 px). `f` {l, r, t, h} the feed's box without its margin, `c` {l, r, t, b} the
 * card's (null: no card up), `vh` the screen's height. Pure.
 */
/**
 * (fix-landscape-notice, verify-pr432b gap 2: with three notices up they were lifted back over the card — the race line under
 * a notice in 292/896 samples at 844x390) Never back over the card now: `vh` no longer limits the margin; the column scrolls
 * inside instead (wideNoticeCap — the card's own "scrolls inside instead of lying on them", option 'c' / wideRoom). `vh` is
 * kept in the signature (callers and tests pass it). Pure.
 */
export const wideNoticeMargin = (f, c, vh) => {
  if (!c || !(f.h > 0) || f.l >= c.r || f.r <= c.l || f.t >= c.b + 6 || f.t + f.h <= c.t) return 0;
  return Math.max(0, Math.ceil(c.b + 6 - f.t));
};
/**
 * (fix-landscape-notice) The notices' max-height once moved down by `mt`: to `vh` less 8 px (the screen's foot, or the tabs'
 * top + 2 where the tabs share the feed's columns) when the column (`f` {t, h}: its top without the margin, its whole height)
 * would pass it, else 0 (no cap). At least 40 px. Pure.
 */
export const wideNoticeCap = (f, mt, vh) => (f.h > 0 && f.t + mt + f.h > vh - 8 ? Math.max(40, Math.floor(vh - 8 - f.t - mt)) : 0);
function wideNoticeTop(card, feed) {
  if (!feed.childElementCount) return { mt: 0, cap: 0 };
  const up = card.getClientRects().length > 0 && !card.hidden && !card.classList.contains('dg-off'), r = feed.getBoundingClientRect(), had = parseFloat(feed.style.marginTop) || 0;
  const c = up ? card.getBoundingClientRect() : null, f = { l: r.left, r: r.right, t: r.top - had, h: Math.max(r.height, feed.scrollHeight) };
  const mt = wideNoticeMargin(f, c && { l: c.left, r: c.right, t: c.top, b: c.bottom }, globalThis.innerHeight);
  // (the tabs, centred at the foot, stand over the feed: the column ends above them where the two share columns, 6 px)
  const tabs = [...doc0(feed).querySelectorAll('#tabs')].filter(shown).map(e => e.getBoundingClientRect()).find(t => t.height > 0 && t.left < f.r && t.right > f.l);
  return { mt, cap: wideNoticeCap(f, mt, tabs ? Math.min(globalThis.innerHeight, tabs.top + 2) : globalThis.innerHeight) };
}
const doc0 = e => e.ownerDocument ?? globalThis.document;
/** (fix-landscape-notice) The feed's max-height (px, 0: none); a capped column scrolls inside. */
function capFeed(feed, cap) {
  const v = cap ? `${cap}px` : '';
  if (feed.style.maxHeight !== v) { feed.style.maxHeight = v; feed.style.overflowY = cap ? 'auto' : ''; }
}
/** (fix-landscape-notice) Whether a notice column at `top`, `h` high, meets the card `t`–`b` (or ends less than 6 px under it). Pure. */
export const sheetMeets = (top, h, t, b) => h > 0 && top < b + 6 && top + h > t;
/**
 * (fix-landscape-notice, Q-FLN-1 (a)) The notices' margin-top on a phone held sideways with the sheet layout (667x375): they
 * begin under the card `c` {t, b} (null: none up) and under `headB` (an open drawer's head row foot, 0: none) + 6 px, over
 * the resting sheet / the drawer; lifted only when they would pass `foot` (the tabs, the village/host card), never above
 * the screen's top 8 px. `top` the column's top without the margin, `h` its height. Pure.
 */
export const sheetNoticeMargin = (top, h, c, headB, foot) => {
  const under = Math.max(c ? c.b : 0, headB || 0);
  let mt = under > 0 && top < under + 6 ? Math.ceil(under + 6 - top) : 0;
  // (fix-loop59, loop-play59 BREAK-1: a tall grouped "This turn" notice, 180–238 px, was lifted 26–84 px back over the race
  //  line. Lifted toward the foot only as far as under the card / the drawer's head row; past that the column is cut at the
  //  foot and scrolls inside: sheetNoticeCap)
  if (h > 0 && top + mt + h > foot) mt = Math.max(under > 0 ? Math.ceil(under + 6 - top) : 8 - top, Math.floor(foot - h - top));
  return mt;
};
/**
 * (fix-loop59, loop-play59 BREAK-1) The notices' max-height on a phone held sideways with the sheet layout, once moved by
 * `mt`: cut at `foot` (the tabs, the village/host card) when the column (`top` without the margin, `h` its whole height)
 * would pass it, else 0 (no cut). At least 40 px. The wide layout's wideNoticeCap. Pure.
 */
export const sheetNoticeCap = (top, mt, h, foot) => (h > 0 && top + mt + h > foot ? Math.max(40, Math.floor(foot - top - mt)) : 0);
/** (fix-lp66) The room an open drawer keeps for its own content under a notice (px): one row of 44-px buttons and its gaps. */
export const DRAWER_ROOM = 52;
/**
 * (fix-lp66, loop-play66 BREAK-3) A notice column over an open drawer (sheet layout sideways, or upright): it begins under the
 * card `c` {t, b} (null: none up) and the drawer's head row foot `headB`, + 6 px, and ends at least DRAWER_ROOM above `foot`
 * (the tabs, the hand bar, the village/host card), cut there (at least 40 px; it scrolls inside). `band`: how far the drawer's
 * content moves down so that no part of it is under the column (the column's foot + 6 − headB). `top` the column's top
 * without its margin, `h` its whole height. Pure. → {mt, cap, band}
 */
export const drawerNotice = (top, h, c, headB, foot, room = DRAWER_ROOM) => {
  const begin = Math.ceil(Math.max(c ? c.b : 0, headB) + 6), maxB = foot - room;
  const cap = h > 0 && begin + h > maxB ? Math.max(40, Math.floor(maxB - begin)) : 0;
  const shown = cap ? Math.min(h, cap) : h;
  return { mt: begin - top, cap, band: h > 0 ? Math.max(0, Math.ceil(begin + shown + 6 - headB)) : 0 };
};
/** (fix-lp66) Move the open drawer's content down by `px` (0: back), under a band of the drawer's head colour (CSS above). */
function drawerBand(doc, px) {
  const panel = doc.getElementById('panel');
  if (!panel?.style?.getPropertyValue || !panel.classList) return;
  const v = px > 0 ? `${px}px` : '';
  if (panel.style.getPropertyValue('--dpl-band') !== v) { if (v) panel.style.setProperty('--dpl-band', v); else panel.style.removeProperty('--dpl-band'); }
  panel.classList.toggle('dpl-band', px > 0);
}
/**
 * (fix-goalcard-lp, loop-play85 LP85-11) The open goal card's max-height on a phone held sideways with the sheet layout:
 * `cap` as placeNotices sized it, but ending 2 px above the resting sheet (`room`: the sheet's top less the card's top),
 * never cutting the race line (`raceFoot`: its foot in the card + 2; fix-loop48's sideTop lifts the card for it). Pure.
 */
export const sideCardCap = (cap, raceFoot, room) => Math.max(raceFoot, Math.min(cap, Math.floor(room - 2)));
// stylesheet notes (fix-phone-goal-card-cut-1222: moved out of the shipped stylesheet string, see above it)
// [typography-2]
//   (typography-2, owner Q-TP-2: (a) "banners down" if S4 still passes, else (b). The leaders' portraits stood 6–10 px over
//   the win rule's last line, and the white names lay on the portraits' light art — 1.3–2.8:1. With the banners 9 px lower
//   alone, English (a three-line rule at 667x375) left 36 px of banner above the confirm line: S4 (≥ 40) failed, so (b):
//   the rule is two lines sideways (a tap shows it whole, below; the goal card has it whole after Join) and the banners
//   stand under its last line. Each name has a dark plate of its own)
// [fix-loop48]
//   (fix-loop48, loop-play48 BREAK-1: sideways — 667x375 — the goal card stood at the portrait phone's top, 150 px, and the
//   resting sheet begins at 170 px: the sheet covered the header's lower half and the whole race line, the one line #429
//   keeps on screen with the card folded. Sideways the card stands in the map's strip between the top row (search, the demo
//   tag) and the sheet: right of the map buttons' column, its header one compact row, the race line
//   under it. goalhud.mjs fit() lifts it if a long race line would still reach the sheet (SIDE_TOP_MIN)
// [typography-2 #2]
//   (typography-2, owner Q-TP-4 (a) with Q-VTP-2 (b), 12-05: 320 px wide — a 1280 px window at 400 % — with the sheet open
//   (half or full), the folded card's three-column header ran under the sheet: "Council 0/2" and the title's last line were
//   hidden. While the sheet is open the folded card is its one-line pill and its Show button (one line, never broken
//   inside the word: 「ひら/く」); the title comes back with the sheet down or the card shown. A tap on the pill shows the
//   card, as Show does (the whole pill and the rule are in it))
// [fix-phone-goal-card-cut-1222]
//   (fix-phone-goal-card-cut-1222, verify-pr858: the open card on an upright phone ended in the middle of its rules' paragraph —
//   390x844: "…the flag castles, science, the great" hard against its lower edge, the sentence going on under it. The card is a
//   scroll box (its rules run to ~2,800 px), so it cannot show them all: its cap now ends just under a WHOLE line (snapCap), and
//   a strip at its foot — the card's own colour, solid under a 1-px fade, 1 px under the line (the next line's ink begins lower, also in a 17.5-px line — 360x640 JA: nothing of it
//   shows at rest), with a small "more below" mark — says that it scrolls. Lines that pass under it while scrolling go under
//   the strip instead of being sliced at the border; at the end of the card the mark is gone and the strip is plain room
//   under the last line. Taps go through it. Its 2-px shadow of the same colour closes the half pixel a sticky box can stand
//   above the card's edge (390x844 @2x JA: the next line's ink showed in that sliver).)
/**
 * (fix-phone-goal-card-cut-1222) The foot of the last WHOLE line above `limit`: `rects` [{t, b}] are a block's line and
 * inline boxes. A box that `limit` cuts (t < limit < b) is not whole, nor is any box on its line (one that shares more than
 * half its height with it: a word beside a taller mark). 0: none. Pure.
 */
export const wholeFoot = (rects, limit) => {
  const cut = rects.filter(r => r.b > limit && r.t < limit);
  const beside = r => cut.some(c => Math.min(r.b, c.b) - Math.max(r.t, c.t) > (r.b - r.t) / 2);
  return rects.filter(r => r.b <= limit && r.b > r.t && !beside(r)).reduce((a, r) => Math.max(a, r.b), 0);
};
/**
 * (fix-phone-goal-card-cut-1222) The open card's max-height on an upright phone when its content does not fit in `cap`: it
 * ends `strip` px (the "more below" strip) + 1 px under `whole`, the foot of the last whole line that leaves that room
 * (px from the card's top edge, its 1-px border counted) — never more than `cap`, never less than `floor` (the race line). `whole` 0
 * (no such line): `cap` as it was. Pure.
 */
export const snapCap = (cap, floor, whole, strip = MORE_STRIP) => (whole > 0 ? Math.max(floor, Math.min(cap, Math.ceil(whole) + 1 + strip + 1)) : cap);
/** (fix-phone-goal-card-cut-1222) How far down a snapped card's lines may reach under `cap` (px from its top edge): above the strip, 1 px clear, the border. Pure. */
export const snapLimit = (cap, strip = MORE_STRIP) => cap - 1 - strip - 1;
const FLOW = new Set(['block', 'list-item', 'flow-root']);
/**
 * (fix-phone-goal-card-cut-1222) wholeFoot over the card: the foot (px from the card's top edge, as with the card scrolled to
 * its top) of the lowest whole line or whole box that ends at or above `limit`. Only the blocks `limit` passes through are
 * opened: a block of blocks is walked, a block of text is read by its line boxes, anything else (a row of chips, a flex row,
 * a table) is whole or not at all. The sticky header and race line are passed over (the cap's floor keeps them).
 */
export function wholeFootIn(card, limit) {
  const y0 = card.getBoundingClientRect().top - card.scrollTop, view = card.ownerDocument?.defaultView ?? globalThis;
  let best = 0;
  const visit = el => {
    for (const e of el.children) {
      if (!e.getClientRects().length) continue;
      const cs = view.getComputedStyle(e);
      if (cs.position !== 'static' && cs.position !== 'relative') continue;
      const r = e.getBoundingClientRect(), t = r.top - y0, b = r.bottom - y0;
      if (b <= limit) { best = Math.max(best, b); continue; }
      if (t >= limit || !FLOW.has(cs.display)) continue;
      const text = [...e.childNodes].some(n => n.nodeType === 3 && n.nodeValue.trim());
      if (!text && e.children.length && [...e.children].every(k => { const d = view.getComputedStyle(k).display; return !d.startsWith('inline') && d !== 'contents'; })) { visit(e); continue; }
      const range = card.ownerDocument.createRange(); range.selectNodeContents(e);
      best = Math.max(best, wholeFoot([...range.getClientRects()].map(x => ({ t: x.top - y0, b: x.bottom - y0 })), limit));
    }
  };
  visit(card);
  return best;
}
const snapWatched = new WeakSet();
/** (fix-phone-goal-card-cut-1222) Whether the card is scrolled to its end (2 px of slack): the strip's mark goes. */
const atEnd = card => card.scrollTop + card.clientHeight >= card.scrollHeight - 2;
/**
 * (fix-phone-goal-card-cut-1222) The upright phone's open card, capped at `cap`: when its content is taller, the cap is
 * snapped to a whole line (snapCap) and the card takes `dpl-snap` (the strip; `dpl-end` at its end). → the cap to set.
 */
function snapCard(card, cap, floor, k = 'dpl-snap', e = 'dpl-end', had = card.classList.contains('dpl-cap') && card.classList.contains(k)) {
  // (the strip is part of scrollHeight while it stands: the content's own height is read without it)
  const over = card.scrollHeight - (had ? MORE_STRIP : 0) > cap - 2;
  const whole = over ? wholeFootIn(card, snapLimit(cap)) : 0;
  card.classList.toggle(k, whole > 0);
  if (!(whole > 0)) {
    card.classList.remove(e);
    // (no room for a line above a strip — 320x568: a 90-px card, its header two lines: it ends under its last whole box
    //  without one, 3 px clear, instead of on the next line's top. Under the 90-px floor if need be, never the race line's)
    const bare = over ? wholeFootIn(card, cap - 3) : 0;
    return bare > 0 ? Math.max(floor > 90 ? floor : 0, Math.min(cap, Math.ceil(bare) + 3)) : cap;
  }
  if (!snapWatched.has(card)) { snapWatched.add(card); card.addEventListener('scroll', () => card.classList.toggle(card.classList.contains('dpl-more') ? 'dpl-fin' : 'dpl-end', atEnd(card)), { passive: true }); }
  card.classList.toggle(e, had && atEnd(card));
  return snapCap(cap, floor, whole);
}
/** (fix-goal-card-wide-cut-1223) The stylesheet's cap of an open card that has no max-height of its own on a phone held
 *  sideways with the wide layout (goalhud.mjs: `#demo-goal{…max-height:calc(100vh - 260px)…}`): 100vh less this, px. */
export const WIDE_CAP_LESS = 260;
/**
 * (fix-goal-card-wide-cut-1223, follow-up to #864) The same whole-line ending and "more below" strip for the open card where
 * an upright phone's rule (placeNotices → snapCard) does not reach — main cut a row or a line there too (844x390: the "Great Work
 * 0%" row; 667x375: "Castles 0/3"; 1280x800: the first rule's paragraph). The cap that stands is read, never written:
 *   - a wide screen (a desktop; a phone held sideways with the wide layout): goalhud.mjs fit()'s max-height, set before it
 *     calls placeNotices (on that phone, while its card is not opened by hand, the stylesheet's: WIDE_CAP_LESS);
 *   - a phone held sideways with the sheet layout: placeNotices' `--dpl-cap`.
 * The snapped height is `--dpl-fit` (class `dpl-fit`: its rule stands over both caps), and the card takes `dpl-more` (the
 * strip; `dpl-fin` at its end) — never `dpl-snap`, the upright phone's. Never taller than the cap, never under the header
 * and the race line. An upright phone, a folded card, a card that fits, a card without a cap: nothing of it is left.
 */
export function snapWide(card, doc = globalThis.document) {
  if (!card?.classList || !card.querySelector || !card.style?.setProperty) return;
  const cap = card.classList.contains('folded') ? 0
    : !narrow() ? parseFloat(card.style.maxHeight) || (sideWide(doc) ? (doc.defaultView?.innerHeight ?? 0) - WIDE_CAP_LESS : 0)
      : card.classList.contains('dpl-cap') && sideSheet(doc) ? parseFloat(card.style.getPropertyValue('--dpl-cap')) : 0;
  let v = 0;
  if (cap > 0) {
    const s = card.querySelector('.dg-race') ?? card.querySelector('.dg-reopen') ?? card.querySelector('header');
    v = snapCard(card, cap, s?.getClientRects?.().length ? Math.ceil(s.getBoundingClientRect().bottom - card.getBoundingClientRect().top + 2) : 0, 'dpl-more', 'dpl-fin', card.classList.contains('dpl-more'));
  } else card.classList.remove('dpl-more', 'dpl-fin');
  const fit = v > 0 && v < cap ? `${v}px` : '';
  if (card.style.getPropertyValue('--dpl-fit') !== fit) { if (fit) card.style.setProperty('--dpl-fit', fit); else card.style.removeProperty('--dpl-fit'); }
  card.classList.toggle('dpl-fit', !!fit);
}
/** (fix-landscape-notice) A phone held sideways with the sheet layout (SIDE_SHEET), after "Continue sideways anyway". */
export const sideSheet = (doc = globalThis.document) => !!globalThis.matchMedia?.(SIDE_SHEET).matches && !!doc.body?.classList.contains('dpl-sideways-ok');
/**
 * (fix-bi3, owner Q-VPR531-1 (a)) A building's tile is being picked on a short screen (a phone held sideways, at most 500 px
 * high): the page's chip row (`#hand-pop[data-pick="build"]`, app.mjs renderHand) stands. The notices are held meanwhile.
 */
export function buildPickShort(doc = globalThis.document) {
  return (doc.defaultView?.innerHeight ?? 900) <= 500 && !!doc.querySelector?.('#hand-pop[data-pick="build"]:not([hidden])');
}
/**
 * (lane6-notices, 2026-12-26) Where the notices stand on a wide screen. 'corner': just above the goal card (the corner HUD,
 * owner r0ze 2026-12-18), while the room between the top bar and the card holds the first notice whole. Else 'top': the
 * right column under the top bar — the rule and the place the live page has for this (hud/livehud.mjs feedSpot, LI-6; the
 * demo does not load that file). With the village bar and a sheet open the card begins right under the bar, and the
 * notices above it were drawn behind the bar and past the screen's top: from 1280x800 to 1920x1080 a player saw 20-40 % of
 * one notice and nothing of a second — also of "an enemy host is on its way to your castle".
 * `cardTop` the card's top, `under` the top bar's foot, `first` the first notice's height, `whole` the column's, `across`
 * the feet of what stands across the right column's head (a milestone's line, an error line, the dial of a narrow window),
 * `keys` the top of what stands under it (the map's keys, an online room's card, a wide card of the bar). A column taller
 * than its place scrolls inside (`cap`, 0: none). `row` (lane6-corner): the foot of the row at the head of the corner, headRow. Pure.
 */
export const WIDE_NOTICE = 72;
/**
 * (lane6-corner, 2026-12-26) The foot of the row with "Search the map" and "Start over", at the head of the left column (`#hud-tl`), screen px; 0 without one.
 * On a wide screen the goal card and the notices stand under it: at nine of thirteen window sizes the folded card lay on both buttons, at two more a notice.
 * With the search open: under its hits. `right`: only what begins left of it.
 */
export const headRow = (doc, right = 372) => Math.max(0, ...[...(doc.querySelectorAll?.('#hud-tl .search-row > *') ?? [])].filter(shown).map(e => e.getBoundingClientRect())
  .filter(r => r.width > 0 && r.height > 0 && r.left < right).map(r => Math.ceil(r.bottom)));
export function wideNotices({ cardTop, under, row = 0, first, whole, across = [], keys }) {
  const room = Math.floor(cardTop - Math.max(under, row) - 16), top = Math.ceil(Math.max(under + 12, ...across.map(b => b + 8))), right = Math.floor(keys - 8 - top);
  const cap = r => (whole > r ? Math.max(40, r) : 0);
  if (room >= Math.max(WIDE_NOTICE, first) || room >= right) return { spot: 'corner', top: 0, cap: cap(room) };
  return { spot: 'top', top, cap: cap(right) };
}
/** The page's side of it: what is measured for `wideNotices`, or null without a notice or a window. */
function wideSpot(doc, feed, cardTop) {
  const win = doc.defaultView, vw = win?.innerWidth, vh = win?.innerHeight;
  const list = [...(feed.children ?? [])].filter(e => shown(e) && !e.classList?.contains('leaving'));
  if (!vw || !vh || !list.length) return null;
  const boxes = sel => [...doc.querySelectorAll(sel)].filter(shown).map(e => e.getBoundingClientRect()).filter(r => r.width > 0 && r.height > 0);
  const w = feed.getBoundingClientRect().width, l = vw - 12 - w, r = vw - 12, meets = b => b.right > l && b.left < r;
  const under = Math.max(0, ...boxes('.topbar').map(b => b.bottom));
  return wideNotices({
    cardTop, under, row: headRow(doc, 12 + w), first: list[0].getBoundingClientRect().height, whole: feed.scrollHeight,
    across: boxes('#mile-banner, #stale-banner, #error-line, .dial').filter(b => meets(b) && b.top < vh / 3).map(b => b.bottom),
    keys: Math.min(vh, ...boxes('.lenses, .map-tools, .minimap, #war-next, #wylls-online.play, #hand-pop[data-mode="card"]').filter(b => meets(b) && b.top > under + 40).map(b => b.top)),
  });
}
export function placeNotices(card, doc = globalThis.document) {
  const st = started, feed = doc.getElementById('feed');
  if (!feed || !st) return;
  play?.lineToasts(doc);   // (phone-play, Q-LP89-1 (a): a notice during play is one line — before anything below reads its height)
  const choice = st.choice.notices;
  if (!narrow()) {
    snapWide(card, doc);   // (fix-goal-card-wide-cut-1223: before the notices read the card's top)
    // (fix-432b: a phone held sideways with the wide layout — the card in the map's strip, SIDE_WIDE — the notices, at the
    //  top right, lay over the card's right half: its Show button and the race line's end. They begin under the card there,
    //  lifted back over it only when they would pass the screen's foot)
    // (fix-landscape-notice: never back over the card; the column scrolls inside above the screen's foot)
    // (corner-hud, owner r0ze 2026-12-18) a wide screen that is not that sideways phone: the notices stand in the
    //  bottom-left corner, just above the goal card (the card, the notices and the village sheet share that corner).
    if (!sideWide(doc)) {
      drawerBand(doc, 0);
      const viewH = doc.defaultView?.innerHeight ?? 0;
      const cr = card.getClientRects?.().length ? card.getBoundingClientRect() : null;
      // (lane6-corner: the card is away for want of room, goalhud.mjs fit — the notices take its place, above what stands below)
      const gap = cr || !card.classList.contains('dg-off') ? NaN : parseFloat(card.style.getPropertyValue('--dg-corner-bottom'));
      const edge = cr && cr.height > 0 ? cr.top : viewH - gap + 8, bottom = viewH && Number.isFinite(edge) ? Math.max(8, Math.ceil(viewH - edge + 8)) : 0;
      // (lane6-notices: no room there for one notice, under the top bar at the right: wideNotices)
      const at = bottom ? wideSpot(doc, feed, edge) : null, top = at?.spot === 'top';
      feed.style.top = top ? `${at.top}px` : 'auto';
      feed.style.right = top ? '12px' : 'auto';
      feed.style.left = top ? 'auto' : '12px';
      feed.style.bottom = top ? 'auto' : bottom ? `${bottom}px` : '';
      if (feed.style.marginTop) feed.style.marginTop = '';
      capFeed(feed, at?.cap ?? 0);
      if (feed.style.zIndex) feed.style.zIndex = '';
      card.classList.remove('dpl-cap'); holdNotices(feed, buildPickShort(doc)); return;
    }
    feed.style.top = ''; feed.style.right = ''; feed.style.left = ''; feed.style.bottom = '';
    drawerBand(doc, 0);
    const { mt, cap } = sideWide(doc) ? wideNoticeTop(card, feed) : { mt: 0, cap: 0 }, v = mt ? `${mt}px` : '';
    if (feed.style.marginTop !== v) feed.style.marginTop = v;
    capFeed(feed, cap);
    if (feed.style.zIndex) feed.style.zIndex = '';
    card.classList.remove('dpl-cap'); holdNotices(feed, buildPickShort(doc)); return; }
  // a phone keeps the stylesheet's place: a rotated screen must not keep the corner's inline edges
  feed.style.top = ''; feed.style.right = ''; feed.style.left = ''; feed.style.bottom = '';
  // Q-LP37-5 (a): while a march is being composed (the order sheet is up), the notices are held — hidden, not dropped —
  // until the order is sent or put away: they lay over the goal card's castle rows ("March here"), the only way to
  // reinforce a held castle on a phone (loop-play37 BREAK-1; 375x667: the whole card). They come back as they were.
  // (fix-bi3, owner Q-VPR531-1 (a), r0ze 2026-12-06 11:55: so they are while a building's tile is picked on a short screen —
  //  a phone held sideways —, where the turn's notice stood over the lit tiles between the top row and the chip row)
  holdNotices(feed, !!doc.getElementById('mc-title') || buildPickShort(doc));
  const up = card.getClientRects().length > 0 && !card.hidden && !card.classList.contains('dg-off');
  const open = up && !card.classList.contains('folded') && !(card.classList.contains('dg-short') && !card.classList.contains('dg-forced')) && !card.classList.contains('dg-auto-fold');
  const notices = feed.childElementCount > 0;
  // (fix-loop59: sideways with the sheet layout a tall column is cut and scrolls inside — not uncut here each pass, which
  //  would throw its scroll back to the top; its whole height is read from scrollHeight instead)
  // (fix-lp59-upright, Q-LP59-1 (a): an upright phone with the drawer open takes the same rule — `upDrawer`)
  const drawer = doc.getElementById('panel')?.dataset.drawer === 'open';
  const side = sideSheet(doc), upright = !side && !globalThis.matchMedia?.(SIDEWAYS).matches, upDrawer = choice !== 'b' && notices && drawer && upright;
  // (fix-vfl59, Q-VFL59-1 (a), r0ze 2026-12-04 21:13: upright with the drawer closed and the goal card open, the same rule
  //  again — `upCard`: a column too tall for the room between the card and the plate starts under the card, is cut above the
  //  plate and scrolls inside, instead of being lifted over the race line and Fold)
  // (fix-vfl59v, Q-VFL59V-1 (a) — owner r0ze 2026-12-05 01:27: the FOLDED card too — its header and Show; a tall column was
  //  lifted over the whole folded card at 375x667. `up`, not `open`: the column begins under the folded header instead)
  const upCard = choice !== 'b' && notices && !drawer && upright && up;
  const sheet = choice !== 'b' && notices && (side || upDrawer || upCard);
  if (!sheet) capFeed(feed, 0);
  const foot = footTop(doc);
  // (c) the open card ends where one notice still fits above the foot (it scrolls inside)
  if (choice === 'c' && open && !drawer) {
    // (fix-vfl59: a cut column's whole height, as before it was cut — the card is sized as it was)
    const reserve = Math.max(84, notices ? (upCard ? Math.max(feed.getBoundingClientRect().height, feed.scrollHeight) : feed.getBoundingClientRect().height) : 0);
    // (fix-vfl59, Q-VFL59-1 (a): with `upCard` the notices scroll inside, so the card keeps its whole race line — at 375x667
    //  the 90-px floor cut a two-line race line's second line, "You: …")
    const race = upCard ? card.querySelector('.dg-race') ?? card.querySelector('.dg-reopen') : null, ct = card.getBoundingClientRect().top;
    // (fix-489, D-merge-queue-42-1: the race line's foot in the card's content — where it lies with the card scrolled to its
    //  top. A race line that scrolls with the body (main before fix-loop60) is up by scrollTop on screen; fix-loop60's sticky
    //  race line (goalhud.mjs, under the sticky header) stays at that foot, so scrollTop is not added back: it was, and every
    //  wheel step raised the cap by what it scrolled — the open card at 390x844 grew 151–542 → 151–1767)
    const pinned = !!race && globalThis.getComputedStyle?.(race).position === 'sticky';
    const floor = race?.getClientRects().length ? Math.max(90, Math.ceil(race.getBoundingClientRect().bottom - ct + (pinned ? 0 : card.scrollTop) + 2)) : 90;
    const cap = Math.max(floor, Math.floor(foot - ct - 6 - reserve - 6));
    // (fix-goalcard-lp, loop-play85 LP85-11: sideways with the sheet layout the 90-px floor took the open card 20 px past the
    //  resting sheet's top — 667x375: card 98–188, sheet 168 — and its rows ran out under the sheet. It ends above the sheet
    //  there, as fix-loop48 keeps its race line: sideCardCap)
    const sr = side ? card.querySelector?.('.dg-race') ?? card.querySelector?.('.dg-reopen') : null;
    // (fix-phone-goal-card-cut-1222: upright, the cap ends under a whole line and the card says that it scrolls — snapCard.
    //  A phone held sideways keeps its own rule above; its strip is snapWide's, just below: dpl-more)
    //  (read before the cap is set: one layout a pass, and the card's scroll is not clamped by a cap set twice)
    if (!upright) card.classList.remove('dpl-snap', 'dpl-end');
    const snapped = upright ? snapCard(card, cap, floor) : 0;
    const v = `${side ? sideCardCap(cap, sr?.getClientRects?.().length ? Math.ceil(sr.getBoundingClientRect().bottom - ct + 2) : 0, foot - ct) : cap}px`;
    const w = snapped ? `${snapped}px` : v;
    if (card.style.getPropertyValue('--dpl-cap') !== w) card.style.setProperty('--dpl-cap', w);
    card.classList.add('dpl-cap');
  } else card.classList.remove('dpl-cap');
  snapWide(card, doc);   // (fix-goal-card-wide-cut-1223: sideways with the sheet layout, the cap above ends under a whole line; upright: cleared)
  // (a) a notice that would not fit under the open card folds it (once per notice); the card opens again when the
  // notices are gone, unless the player pressed Show / Fold in between
  if (choice === 'a') {
    const first = feed.firstElementChild;
    if (open && first && !st.seen.has(first)) {
      st.seen.add(first);
      const cr = card.getBoundingClientRect();
      if (cr.bottom + 6 + feed.getBoundingClientRect().height > foot) { card.classList.add('folded'); st.auto = card; }
    }
    if (!notices && st.auto === card && card.classList.contains('folded')) { card.classList.remove('folded'); st.auto = null; }
  }
  // the notices move under the card (a, c; b: they lie over it) ... but never past the foot
  const had = parseFloat(feed.style.marginTop) || 0, top = feed.getBoundingClientRect().top - had, h = notices ? Math.max(feed.getBoundingClientRect().height, sheet ? feed.scrollHeight : 0) : 0;
  const cr = up && notices ? card.getBoundingClientRect() : null;
  let mt = choice !== 'b' && cr && top < cr.bottom + 6 && top > cr.top - 60 ? Math.ceil(cr.bottom + 6 - top) : 0;
  // (fix-loop35, loop-play35 BREAK-2: lifted UP when it must be — over the goal card, never above the screen's top 8 px;
  //  it was clamped at 0 and could only move down, so on a 375x667 phone with the village sheet at half a notice standing
  //  at 212..314 kept its last 34 px and "View" under the sheet's top at 280)
  // (fix-landscape-notice, D-verify-pr432-2: a phone held sideways with the sheet layout — 667x375 — has 25 px between the
  //  card's race line (foot 145) and the resting sheet (170): every notice was lifted back over the card, the race line under
  //  it in 127/200 samples and a real tap on Show timed out. There the notice stays under the card and lies over the resting
  //  sheet's top instead — the sheet's head, not its buttons, the tabs or the village/host card, which still count as the
  //  foot; the wide layout's own rule, notices begin under the card (wideNoticeMargin). Q-FLN-1 (a), recommended)
  //  With the drawer open there (half up, 146 px, the card folded to its header at 98–129) a notice that would meet the card
  //  goes under the card and under the drawer's head row (its title and ×), over the drawer's content.
  const headB = sheet && drawer ? Math.max(0, ...[...doc.querySelectorAll('#panel .panel-head, #panel [data-act="drawer-close"]')].filter(shown).map(e => e.getBoundingClientRect().bottom)) : 0;
  // (fix-lp59-upright, Q-LP59-1 (a), r0ze 2026-12-04 17:59: upright — 390x844, 375x667 — with the village / host drawer half
  //  open, a long notice that did not fit between the auto-folded card's foot and the drawer was lifted here over the card's
  //  race line and "Show" (loop-play59: d 30/1,423 samples, f 34/1,060, k5 18 + 9 on Fold). As sideways (Q-FLN-1 (a)): one
  //  that would pass the drawer's top goes under the card and under the drawer's head row (title, ×), over the top of its
  //  content, cut above the tabs / the hand bar and scrolling inside; nothing is held, so an attack warning is not delayed)
  const crosses = notices && top + mt + h > foot;
  if (notices && top + mt + h > foot) mt = Math.max(8 - top, Math.floor(foot - h - top));
  // (fix-vfl59, Q-VFL59-1 (a): `upCard` — the column stops above the plate itself, `foot`, not over its top)
  // (fix-bh7, owner Q-BH7-4 (a), r0ze 2026-12-07 18:55) a drawer opened high — its top at or above 120 px, the full-height
  //  drawer (top 60 at 375x667) or a half drawer on a short sideways phone — is not a foot (footTop), so a short notice
  //  stayed at the feed's z under it (bug-hunt-1207 N1), an attack warning too. Like the half drawer: a notice that meets it
  //  goes under its head row, over its content, z 23
  const dr = sheet && drawer && notices ? doc.getElementById('panel')?.getBoundingClientRect() : null;
  const high = !!dr && dr.height > 0 && dr.top <= 120 && top + mt + h > dr.top;
  let overSheet = upDrawer || upCard ? crosses || high : sheet && (!drawer || high || (!!cr && sheetMeets(top + mt, h, cr.top, cr.bottom)));
  let cap = 0;
  if (overSheet) { const sf = upCard ? foot : footTop(doc, false); mt = sheetNoticeMargin(top, h, cr && { t: cr.top, b: cr.bottom }, headB, sf); cap = sheetNoticeCap(top, mt, h, sf); }
  // (fix-lp66, loop-play66 BREAK-3: with the drawer open — sideways 667x375 / 667x360 / 740x360, upright 390x844 / 375x667 —
  //  the notice lay over the drawer's content: its × on the Village card's "Build", a tap meant for Build closed the notice,
  //  and a new warning each turn kept it there. The drawer now makes room for it, as Material's snackbar moves the controls
  //  it would cover (CoordinatorLayout): the column begins under the card and the drawer's head row, is cut so that a row of
  //  the drawer (DRAWER_ROOM) still shows above the tabs, and the drawer's content starts under it — a band of the drawer's
  //  own head colour lies under the notice, the content scrolls beneath that band. No button of the drawer is under a notice)
  let band = 0;
  const held = feed.hasAttribute('data-dpl-hold');
  if (sheet && drawer && headB > 0 && !held) {
    const sf = footTop(doc, false), b0 = top + mt + (cap ? Math.min(h, cap) : h);
    if (b0 > headB) {
      const d = drawerNotice(top, h, cr && { t: cr.top, b: cr.bottom }, headB, sf);
      mt = d.mt; cap = d.cap; band = d.band; overSheet = true;
    }
  }
  drawerBand(doc, band);
  if (sheet) capFeed(feed, cap);
  const v = mt ? `${mt}px` : '';
  if (feed.style.marginTop !== v) feed.style.marginTop = v;
  const hs = cap ? Math.min(h, cap) : h;
  // over the goal card wherever the two meet (b always; a and c when lifted to fit)
  const over = !!cr && top + mt < cr.bottom && top + mt + hs > cr.top;
  // (fix-landscape-notice: over the resting sheet where it meets it — the sheet stands over the feed otherwise)
  // (fix-loop59, loop-play59 BREAK-1: one that also met the card took the card's z + 1 = 22 = the sheet's own z and sank
  //  under the sheet by DOM order — its text, View and × hidden. Over the sheet it is always strictly above the sheet)
  const pr = overSheet && notices ? doc.getElementById('panel')?.getBoundingClientRect() : null;
  const onSheet = !!pr && pr.height > 0 && top + mt + hs > pr.top;
  const zc = over ? (parseInt(getComputedStyle(card).zIndex, 10) || 21) + 1 : 0;
  const zs = onSheet ? (parseInt(getComputedStyle(doc.getElementById('panel')).zIndex, 10) || 22) + 1 : 0;
  const z = zc || zs ? String(Math.max(zc, zs)) : '';
  if (feed.style.zIndex !== z) feed.style.zIndex = z;
}

/**
 * Q-LP39-1 (a): the notices' 45 s life (hud/feed.mjs TOAST_MS = NOTICE_MS, counted from each notice's `at`) stands still while they
 * are held: every notice that was live when the hold began, or came during it, has its `at` moved on by the time that
 * passed since `last` (one that came after `last` starts from `now`, so no notice is ever dated after `now`).
 * loop-play39 BREAK-1: a hold longer than 45 s lost the notices that came meanwhile for good, unseen — "your castle is
 * under attack" among them. `held`: the ids of the held notices (live at the hold's start, or come since). Mutates the
 * notices' `at` only (nothing of them is saved: the demo's save holds no feed). → the number of notices moved.
 */
export function pauseNotices(feed, held, last, now) {
  let n = 0;
  if (!(now > last)) return n;
  for (const x of feed ?? []) {
    if (!held.has(x.id) || !Number.isFinite(x.at)) continue;
    const at = Math.min(x.at + (now - last), now);
    if (at !== x.at) { x.at = at; n++; }
  }
  return n;
}
/** The notices a hold takes in: the live, not quiet ones at its start, and every one that came since (by id). */
export function heldIds(feed, ids, start, now) {
  for (const x of feed ?? []) if (!x.quiet && Number.isFinite(x.at) && (ids.has(x.id) || x.at >= start || now - x.at < NOTICE_MS)) ids.add(x.id);
  return ids;
}
/** hud/feed.mjs TOAST_MS (a notice's life), mirrored: importing feed.mjs here would pull the page's notice code into this
 *  file's closure (scripts/ci/scan-node-key-tests.mjs); web-frontier-demo-fix-loop39.test.mjs pins the two equal. */
export const NOTICE_MS = 45_000;
/** Q-LP39-1 (b): more than this many notices came during a hold → one line on release. */
export const HELD_LINE_OVER = 3;
const HELD_LINE_MS = 12_000;
let hold = null;
/** Hold (hide) the notices or let them show again (Q-LP37-5 a); while held, their life stands still (Q-LP39-1 a). */
function holdNotices(feed, on, doc = feed.ownerDocument) {
  const now = Date.now();
  if (on && hold) { tickHold(now); return; }
  if (on === feed.hasAttribute('data-dpl-hold') && !hold) return;
  if (on) {
    const before = new Set((PAGE_FS.feed ?? []).map(x => x.id));
    hold = { start: now, last: now, ids: heldIds(PAGE_FS.feed, new Set(), now, now), before, timer: setInterval(() => tickHold(Date.now()), 250) };
    feed.setAttribute('data-dpl-hold', '');
    return;
  }
  tickHold(now);
  clearInterval(hold?.timer);
  const came = hold ? (PAGE_FS.feed ?? []).filter(x => !x.quiet && !hold.before.has(x.id)).length : 0;
  hold = null;
  feed.removeAttribute('data-dpl-hold');
  if (came > HELD_LINE_OVER) heldLine(doc, came);
}
function tickHold(now) {
  if (!hold) return;
  heldIds(PAGE_FS.feed, hold.ids, hold.start, now);
  pauseNotices(PAGE_FS.feed, hold.ids, hold.last, now);
  hold.last = now;
}
/** Q-LP39-1 (b): "While you chose: N notices — More → Notifications", above the foot, for a few seconds (× closes it). */
function heldLine(doc, n) {
  doc.getElementById('dpl-held')?.remove();
  const el = doc.createElement('div');
  el.id = 'dpl-held'; el.setAttribute('role', 'status'); el.dataset.n = String(n);
  const t = T();
  el.innerHTML = `<p>${esc(t.heldMany(n))}</p><button type="button" data-dpl="held-x" aria-label="${esc(t.close)}">×</button>`;
  el.style.bottom = `${Math.max(8, Math.round(globalThis.innerHeight - footTop(doc) + 6))}px`;
  (doc.body ?? doc.documentElement).appendChild(el);
  el.addEventListener('click', e => { if (e.target.closest?.('[data-dpl="held-x"]')) el.remove(); });
  setTimeout(() => el.remove(), HELD_LINE_MS);
}

/** Q-LPP-2 (a), (b): the March card on a phone (called from the goal card's placement; c is a press handler). */
export function phoneMarch(doc = globalThis.document) {
  const st = started;
  if (!st) return;
  // (by its box, not its visibility: (a) hides it)
  const pop = doc.querySelector('.hand-pop'), far = narrow() && pop && pop.getClientRects().length > 0 ? pop.querySelector('[data-act="hand-far"]') : null;
  const host = far ? doc.querySelector('.hand [data-act="hand-march"]')?.dataset.host ?? '' : '';
  const choice = st.choice.march;
  // (a) the cards step aside; a strip at the top says what to press and leads back
  const pick = choice === 'a' && !!far;
  if (doc.body.classList.contains('dpl-pick') !== pick) doc.body.classList.toggle('dpl-pick', pick);
  let strip = doc.getElementById('dpl-pick');
  if (pick && !strip) {
    const t = T();
    strip = doc.createElement('div'); strip.id = 'dpl-pick'; strip.setAttribute('role', 'status');
    strip.innerHTML = `<p>${esc(t.pick)}</p><button type="button" data-dpl="chart">${esc(t.chart)}</button><button type="button" class="primary" data-dpl="back">${esc(t.back)}</button>`;
    st.frontier().appendChild(strip);
  } else if (!pick && strip) strip.remove();
  // (b) the flag castles to march on (marchCastles: the ones the player does not hold, and the own one), each with "March here", inside the March card
  // (Q-LP36-1 a: the list is folded again whenever the March card goes; while it stands on a phone it is kept short —
  //  its two far ways side by side, the march rule in small type — so the map shows above it)
  if (!far) st.castlesOpen = false;
  if (pop && pop.classList.contains('dpl-march') !== (choice === 'b' && !!far)) pop.classList.toggle('dpl-march', choice === 'b' && !!far);
  // (owner r0ze 2026-11-30 Q-LP40-2 (a), loop-play40 BREAK-2: on a 375x667 phone the March card (175–425 px) and the host
  //  bar under it (425–609 px) covered the whole map, under "Press the destination tile", and a blind press in the strip
  //  left composed an order to a tile no one could see. While the March card stands on a phone the host bar steps aside —
  //  as on the guide's own path — and the card folds to its title row (its × leads back) and the castle row, at the foot;
  //  the goal card folds to its header (goalhud.mjs fit, `marchUp`). Layout only.)
  const up = marchUp(choice, !!far);
  if (doc.body.classList.contains('dpl-marchup') !== up) doc.body.classList.toggle('dpl-marchup', up);
  if (choice === 'b' && far && host) {
    if (Date.now() - st.castlesAt > 1500) { st.castlesAt = Date.now(); loadCastles(st); }
    // (phone-play, owner r0ze 2026-12-11 02:02 Q-LP89-2 (a): "list 2–3 nearest camps first (with "N defending"), marker last")
    const html = marchListHtml({ camps: st.camps, castles: st.castles, marker: st.marker, host, from: hostPlace(PAGE_FS, host), open: st.castlesOpen });
    const box = pop.querySelector('.dpl-castles');
    if (html && (!box || box.dataset.html !== html)) {
      const had = boxFocusKey(box, doc);
      box?.remove();
      const el = doc.createElement('div'); el.className = 'dpl-castles'; el.dataset.html = html; el.innerHTML = html;
      const foot = pop.querySelector('.pop-far');
      if (foot) foot.before(el); else pop.appendChild(el);
      refocusBox(el, had);
    }
  }
  // the order sheet a castle's "March here" opened: its destination is that castle's tile
  if (st.pending) {
    if (Date.now() - st.pending.at > 6000) st.pending = null;
    else if (doc.getElementById('mc-title')) {
      const b = doc.createElement('button'), p = st.pending;
      st.pending = null;
      b.type = 'button'; b.hidden = true; Object.assign(b.dataset, { act: 'dest-quick', p: p.p, q: p.q, tile: p.tile });
      st.frontier().appendChild(b); b.click(); b.remove();
    }
  }
}
/**
 * (bug-hunt-goalhud-1) The control of the March card's castle box that holds the keyboard's focus, as a key that survives the
 * box being written anew (`data-dpl`, `data-dpl-castle`, `data-dpl-marker`), or null when the focus is not in `box`. The box
 * is replaced whole when its markup changes — the fold pressed (aria-expanded), a distance or the list changed by the
 * 1.5 s castle read — and the focused button went with it: the focus fell to <body>. Pure (reads `doc.activeElement`).
 */
export function boxFocusKey(box, doc = globalThis.document) {
  const a = doc?.activeElement;
  if (!box || !a || a === box || !box.contains?.(a)) return null;
  const d = a.dataset ?? {};
  return d.dpl ? `[data-dpl="${d.dpl}"]` : d.dplCastle !== undefined ? `[data-dpl-castle="${d.dplCastle}"]` : d.dplMarker !== undefined ? `[data-dpl-marker="${d.dplMarker}"]` : d.dplCamp !== undefined ? `[data-dpl-camp="${d.dplCamp}"]` : '[data-dpl="castles"]';
}
/** Focus `key`'s control in the new box (boxFocusKey); a castle row that is gone gives the focus to the list's fold row. */
export function refocusBox(box, key) {
  if (!key || !box) return false;
  const el = box.querySelector?.(key) ?? box.querySelector?.('[data-dpl="castles"]') ?? null;
  if (!el) return false;
  el.focus?.({ preventScroll: true });
  return true;
}
/** Q-LP40-2 (a): whether the March card stands folded over a hidden host bar (a phone's March card, `far`: its far ways are in it). Pure. */
export const marchUp = (choice, far) => choice === 'b' && !!far;
async function loadCastles(st) {
  try {
    const live = await globalThis.__wyllsDemo?.world?.(), g = live?.goal?.();
    if (!g || g.player === null || g.player === undefined) { st.castles = []; st.marker = null; st.camps = []; return; }
    st.camps = play ? play.campsOf(live.camps?.()) : [];
    st.marker = markerOf(g);
    st.castles = marchCastles(g);
  } catch { /* the world is reloading: the next look */ }
}
/**
 * The castles of the March card's list, from goal record `g`: every one the player does not hold — the own nation's too while
 * a rival holds it, for it counts for that rival (demo-design-batch, Q-LP33-1) — and, while it is held, the player's own flag
 * castle (lane 7, 2026-12-30: whoever wins by science has to keep troops in it, and on a phone no row led there, while
 * the desktop's "Nearby destinations" had it, Q-LP37-5 (c)). `own` on the player's own one: 'held' | 'lost'. Pure.
 */
export const marchCastles = g => g.castles.filter(c => c.holder !== g.player || c.nation === g.player)
  .map(c => ({ nation: c.nation, holder: c.holder, p: c.p, q: c.q, tile: c.tile, ...(c.nation === g.player ? { own: c.holder === g.player ? 'held' : 'lost' } : {}) }));
/** Where host `id` stands (the page's read of its province): `{p, q, tile}`, or null. */
export function hostPlace(FS, id) {
  if (!id) return null;
  for (const env of FS?.provinces?.values?.() ?? []) {
    const pv = env?.province, e = pv?.entries?.find?.(x => x && x.state >= 1 && x.state <= 3 && String(x.id) === String(id));
    if (e && Number.isInteger(pv.p) && Number.isInteger(pv.q) && Number.isInteger(e.tile)) return { p: pv.p, q: pv.q, tile: e.tile };
  }
  return null;
}
/**
 * (fix-loop36, loop-play36 nit-3) The castles with their straight distance in tiles from the host (`from`: hostPlace),
 * nearest first — the list was in nation order with no distance, and a newcomer took the first name (Aster's, 9 turns
 * away). The distance is the straight one: the order sheet then says the route's own arrival turn. Without `from` the
 * list stays in nation order, with no distance. Pure.
 */
export function castlesByDistance(castles, from) {
  const a = from ? tileHex(from.p, from.q, from.tile) : null;
  const rows = castles.map((c, i) => { const b = a ? tileHex(c.p, c.q, c.tile) : null; return { ...c, away: a && b ? hexDistance(a.q, a.r, b.q, b.r) : null, i }; });
  return a ? rows.sort((x, y) => (x.away ?? 1e9) - (y.away ?? 1e9) || x.i - y.i) : rows;
}
/**
 * (recs-lp41-43, owner Q-LP42-4 (a)) The unexplored marker as the March card's quick list reads it, from goal record `g`:
 * its tile (or, when it is more than one march from the village, the first stop on the way — the goal card's own legs),
 * who holds it, and the stop count. Null without the exploration path, before the marker is posted, or after a result. Pure.
 */
export function markerOf(g) {
  const x = g?.exploration;
  if (!x?.marker || g.result) return null;
  const legs = Array.isArray(x.legs) ? x.legs : [], stops = legs.filter(l => !l.last);
  const to = stops.length ? stops[0] : x.marker;
  return { p: to.p, q: to.q, tile: to.tile, stop: stops.length ? 1 : 0, legs: legs.length, holder: x.holder ?? null, mine: x.holder !== null && x.holder !== undefined && x.holder === g.player };
}
/**
 * (phone-play, owner Q-LP89-2 (a)) The March card's quick list in its order: the nearest camps first, then the flag
 * castles' folded row (Q-LP36-1 a), the unexplored marker LAST. The camp rows are the phone-play chunk's (phoneplay.mjs
 * campRows / campsHtml): none until it has come. Pure but for that.
 */
export function marchListHtml({ camps = [], castles = [], marker = null, host = '', from = null, open = false } = {}) {
  return (play ? play.campsHtml(play.campRows(camps, from), host) : '') + castlesHtml(castles, host, from, open) + markerHtml(marker, host, from);
}
/** The March card's marker row (HTML): "The unexplored marker · N tiles away" (or "Take the marker from X", "Reinforce the marker"; "stop 1 of 2 on the way") and "March here". '' without it. Pure. */
export function markerHtml(mk, host, from = null) {
  if (!mk) return '';
  const t = T(), a = from ? tileHex(from.p, from.q, from.tile) : null, b = tileHex(mk.p, mk.q, mk.tile), away = a ? hexDistance(a.q, a.r, b.q, b.r) : null;
  const name = mk.mine ? t.markerReinforce : mk.holder !== null ? t.markerTake(CIV_NAMES[KEYS[mk.holder]] ?? '—') : t.marker;
  const sub = [mk.stop ? t.markerStop(mk.stop, mk.legs - 1) : null, Number.isInteger(away) ? t.away(away) : null].filter(Boolean).join(' · ');
  return `<ul class="dpl-marker-list" style="list-style:none;margin:4px 0 0;padding:0"><li data-marker="${mk.stop}"${Number.isInteger(away) ? ` data-away="${away}"` : ''}><span>${esc(name)}${sub ? `<small class="dpl-away"> · ${esc(sub)}</small>` : ''}</span><button type="button" data-act="compose" data-host="${esc(host)}" data-stay="map" data-dpl-marker="1" data-p="${mk.p}" data-q="${mk.q}" data-tile="${mk.tile}">${esc(t.march)}</button></li></ul>`;
}
/**
 * The March card's castles (Q-LPP-2 b). Folded (owner r0ze 2026-11-30 Q-LP36-1 a, loop-play36 BREAK-1: the list made the
 * card cover the whole map on a phone, under "Press the destination tile"): ONE row, "March on a flag castle (n) ›";
 * a press on it opens the list (`open`), a press again folds it. The player's own flag castle (`own`, marchCastles) stands
 * first, however far it is, and says that it is theirs, also while a rival holds it; not for a host that already stands on it. Pure.
 */
export function castlesHtml(castles, host, from = null, open = false) {
  const rows = castlesByDistance(castles, from).filter(c => !c.own || c.away !== 0).sort((a, b) => !!b.own - !!a.own);
  if (!rows.length) return '';
  const t = T(), name = n => CIV_NAMES[KEYS[n]] ?? '—';
  const fold = `<button type="button" class="dpl-fold" data-dpl="castles" aria-expanded="${open}"><span>${esc(t.castlesFold(rows.length))}</span><i aria-hidden="true">${open ? '⌄' : '›'}</i></button>`;
  if (!open) return fold;
  return `${fold}<ul class="dpl-castles-list" style="list-style:none;margin:0;padding:0">${rows.map(c => `<li data-castle="${c.nation}"${Number.isInteger(c.away) ? ` data-away="${c.away}"` : ''}><span>${esc(c.own ? (c.own === 'lost' ? t.castleLost : t.castleOwn) : t.castle(name(c.nation)))}${Number.isInteger(c.away) ? `<small class="dpl-away"> · ${esc(t.away(c.away))}</small>` : ''}</span><button type="button" data-act="compose" data-host="${esc(host)}" data-stay="map" data-dpl-castle="${c.nation}" data-p="${c.p}" data-q="${c.q}" data-tile="${c.tile}">${esc(t.march)}</button></li>`).join('')}</ul>`;
}
