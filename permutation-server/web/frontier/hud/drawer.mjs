// The drawer (UX design section 6): `#panel` is closed when nothing is
// selected or open; it slides in from the right on desktop and is the
// bottom sheet on phones (at rest a peek that shows the village plate).
// One function decides what it shows, from the store alone:
//
//   practice | report            a run or a report takes the drawer
//   holding | hosts | marches | more   a dock press (FS.tab)
//   march                        an order being composed on the map
//   inspect                      a selection on the map
//   guide                        the list of the guide's steps, on demand
//   nation | wait | join         the first minute: the six banners, the wait for the village, something to mend
//   null                         closed: the world has the screen
//
// "Map" closes it (closeDrawer). The practice and spectator pages have one
// panel each; it can be put away and brought back from the dock. The
// spectator's also comes back for a place chosen on the map after it was put
// away: that place's card heads the panel, and a spectator who had closed it
// got nothing but the hover tip for a village or a keep they pressed.
import { L } from '../../lang.mjs';
import { subjectOf } from './subject.mjs';

/** The viewer has a village (provisional or final). */
export const holdsLand = FS => ['provisional', 'final'].includes(FS.land?.stage);

/**
 * What the page knows about who is looking (UX design 12.3: no false state at load). `known`: the viewer's
 * record has answered (a village, a request, a nation, or truly nothing), or there is nobody to ask about (no
 * wallet on this device); `pending`: the page is still asking; `unreachable`: it asked and got no answer (the
 * season's record did not come, or the first look at the viewer's record failed: `FS.viewerMissed`, set once by
 * app.mjs when play starts). Until it is `known` the HUD says that it is reading the record and offers nothing
 * that depends on the answer: never "not joined" with a join button for a player who has a village.
 */
export function viewerState(FS) {
  if ((FS.mode ?? 'play') !== 'play') return 'known';
  // (workstream 07: the viewer's record was asked for and has never answered — controller.applyMeResult's error, and no
  // answer since the viewer was set (`FS.meAnswered`) — and nothing of the viewer is known: unreachable, not "not joined".
  // `FS.land` is always set (landState(null) is {stage: 'none'}), so without this a failed first read opened the nation
  // choice for a player who has a village. A record that answered before and fails now keeps what it showed: a Citizen,
  // a village, or "not joined" (workstream 16's review of 9b547d9d: a refresh failing in the nation choice closed it).)
  if (FS.meStatus === 'error' && !FS.meAnswered && !FS.citizen && !(FS.holdings ?? []).length) return 'unreachable';
  // (2026-11-17, ⑦: a wallet whose record is still being asked for — controller.adoptConnectedWallet sets 'loading', and
  //  only an answer or a failure ends it — is not known yet. `FS.land` is set the moment a wallet is adopted
  //  (landState(null)), so the line below said "known: not joined" in that gap: after a wallet switch, and after a start
  //  whose first read threw before the record was asked. Waiting, not the nation choice.)
  if (FS.wallet && FS.meStatus === 'loading' && !FS.meAnswered && !FS.citizen && !(FS.holdings ?? []).length) return 'pending';
  if (FS.land || FS.citizen || (FS.holdings ?? []).length) return 'known';
  if (!FS.playReady) return FS.error && !FS.record ? 'unreachable' : 'pending';
  return FS.viewerMissed ? 'unreachable' : 'known';
}
export const viewerKnown = FS => viewerState(FS) === 'known';

/**
 * The join flow is open by itself until a village exists (after the first refresh, and only once the viewer's
 * record has answered; never for a spectator), and never while the title scene stands (`FS.titleUp`: nothing
 * of the game opens behind it).
 */
export const joinOpen = FS => !!FS.playReady && viewerKnown(FS) && !holdsLand(FS) && !FS.joinShut && !FS.titleUp;

/** The action bar holds the selection: one of the viewer's own villages or hosts (hud/subject.mjs). */
export const handHolds = FS => { try { return !!subjectOf(FS); } catch { return false; } };

/** What the drawer shows: `{kind}` or null when it is closed. */
export function drawerOf(FS) {
  const mode = FS.mode ?? 'play';
  // (`FS.shutAt`: the selection the spectator's panel was put away with. It stays away for that one; the map's next
  // selection is a new object and opens it, and letting the selection go puts it away again)
  if (mode !== 'play') return FS.drawerShut && !(mode === 'spectate' && FS.selected && FS.selected !== FS.shutAt) ? null : { kind: mode };
  if (FS.practice) return { kind: 'practice' };
  if (FS.report) return { kind: 'report' };
  const tab = FS.tab ?? 'map';
  // (round 18, 2026-11-14: an order being written on the map comes before the first village's welcome. In a two-person
  //  test world the welcome, not yet put away, stood over the order card that a fort's row had just opened, and the seal
  //  could not be reached until the player closed a card they had not asked for. The welcome is not put away by this: it
  //  stands again once the order is sent or set aside.)
  if (FS.homeGrant && !FS.titleUp && !(tab === 'map' && FS.compose)) return { kind: 'home' };
  if (tab !== 'map') return { kind: tab };
  if (FS.compose) return { kind: 'march' };
  // the viewer's own village or host is selected: the action bar has it (hud/hand.mjs), and the drawer stays shut
  // unless its details were asked for (`FS.inspectOpen`: the bar's "more")
  if (FS.selected) return handHolds(FS) && !FS.inspectOpen ? null : { kind: 'inspect' };
  if (FS.guideOpen) return { kind: 'guide' };
  if (joinOpen(FS)) return { kind: joinKind(FS) };
  return null;
}

/**
 * Which first-minute screen the join flow is at (UX design section 7): `nation` — the six
 * banners, while the viewer has not joined; `wait` — joined, the first village is being
 * placed (the camera rests over the home wedge, the countdown runs, practice is offered);
 * `join` — something to mend first (no wallet after joining, the in-game key).
 */
export function joinKind(FS) {
  const stage = FS.land?.stage ?? 'none';
  if (stage === 'none') return 'nation';
  // (⑳: an NFT Citizen has no in-game key to mend, its owner's wallet signs: it waits for its village like any other)
  if (!FS.wallet || (!FS.resident && (!FS.session || FS.sessionProblem))) return 'join';
  return ['joined', 'ticket', 'refugee'].includes(stage) ? 'wait' : 'join';
}

/**
 * Close the drawer: the store goes back to "nothing selected or open". A
 * march being composed is an order in progress, not a panel: it stays (its
 * card has its own cancel), so the drawer may still show it.
 */
export function closeDrawer(FS) {
  if ((FS.mode ?? 'play') !== 'play') { FS.drawerShut = true; FS.shutAt = FS.selected ?? null; return FS; }
  FS.tab = 'map';
  FS.report = null;
  FS.practice = null;
  FS.selected = null;
  FS.inspectOpen = false;
  if (FS.hand) FS.hand = null;
  FS.guideOpen = false;
  if (!holdsLand(FS)) FS.joinShut = true;
  return FS;
}

/** The drawer's title. */
export function drawerTitle(d) {
  return ({ practice: () => L`練習`, report: () => L`衝突の報告`, holding: () => L`村`, hosts: () => L`軍勢`, marches: () => L`進軍`, more: () => L`その他`,
    march: () => L`進軍の準備`, inspect: () => L`選択`, guide: () => L`ガイド`, join: () => L`参加`, nation: () => L`国選び`, territory: () => L`領土`, home: () => L`最初の村`, wait: () => L`村を待つ`, spectate: () => L`観戦` })[d?.kind]?.() ?? L`地図`;
}

/** The drawer's mark beside its title (hud/icons.mjs). */
export const DRAWER_ICON = Object.freeze({ practice: 'swords', report: 'scroll', holding: 'home', hosts: 'sword', marches: 'banner', more: 'scroll', march: 'seal', inspect: 'eye', guide: 'compass', join: 'banner', nation: 'banner', territory: 'banner', home: 'home', wait: 'hourglass', spectate: 'eye' });

/**
 * The kinds shown as a document over the map (UX design 8.3: a wide parchment card), not in
 * the side drawer: the battle report and the practice battle. The page marks them with
 * `data-doc="wide"` on the panel and the body; the corner pieces then stay where they are
 * and the camera counts nothing as covered at the right (hud/insets.mjs).
 */
export const WIDE = Object.freeze(new Set(['practice', 'report']));
/** The nation choice is a stage of its own: six banners standing along the foot of the map (`data-doc="stage"`). */
export const STAGE = Object.freeze(new Set(['nation']));

/** The kinds that lift the phone sheet from its peek (a selection or an order stays low: the map is being used). */
/** A phone held sideways (the demo's phonelayout.mjs SIDEWAYS; frontier.css's sideways rules). */
export const SIDEWAYS_PHONE = '(orientation: landscape) and (max-height: 500px) and (pointer: coarse)';
/**
 * (fix-opening, owner Q-FO-1 (a), r0ze 2026-12-10) Whether drawer `kind` opening on a phone stays at the sheet's peek
 * instead of lifting it (LIFTS): the first village's welcome on a phone held sideways, for the first look only (`low`:
 * FS.openingLow, until the player first touches the map or the sheet). At 667x375 the lifted sheet left no map at all.
 */
export const lowFirstLook = (kind, { sideways = false, low = false } = {}) => kind === 'home' && !!sideways && !!low;
export const LIFTS = Object.freeze(new Set(['practice', 'report', 'holding', 'hosts', 'marches', 'more', 'guide', 'join', 'nation', 'territory', 'home', 'wait', 'spectate']));

/** A part of the drawer that scrolls by itself above a foot that stays (the order's body above its seal: `data-scroll`) never rests with a row cut by the foot. */
export const ROW_GAP_MAX = 160;
/** A part held at its min-height grows by this many px at most to show the row at its foot whole (the clear paper between an order's foot lines and its keys: frontier.css `.order-foot` gap 8 px + the keys' own 10 px, less the fade). */
export const ROW_GROW_MAX = 12;
/** A gap of this many px or more carries the "goes on below" mark. */
export const GAP_MARK_MIN = 36;
/**
 * At rest (not scrolled) such a part ends on a whole row: the room a half-seen row would take is left as bare paper
 * (`--row-gap` on the part, its bottom margin: frontier.css `.order-body`). The second review: a strength bar lay half
 * under the order's summary line. Scrolling shows the rest as before. `rowsOf(part)` gives the rows to look at.
 */
export function settleRows(doc = globalThis.document, rowsOf = part => part.querySelectorAll(':scope > *, :scope .versus > div, :scope .mc-odds > *, :scope .mc-def > li, :scope .mo-cell > *, :scope .mc-dest > *')) {
  let n = 0;
  for (const part of doc?.querySelectorAll?.('[data-scroll]') ?? []) {
    part.style?.setProperty?.('--row-gap', '0px');
    part.style?.removeProperty?.('min-height');
    // (a gap tall enough to read as a hole carries a small mark that the page goes on below: frontier.css `[data-gap="more"]`)
    if (part.dataset && part.dataset.gap) part.dataset.gap = '';
    const h = part.clientHeight;
    if (!(h > 0) || part.scrollTop > 0 || part.scrollHeight <= h + 1) continue;
    // (fix-march-portrait-cut-1223, D-fix-demo-march-cutline-1223-4) the outlook's cells (hud/marchcard.mjs outlook: a
    // key, a figure, a note of several lines) are looked at line by line — on an upright phone (390 × 844) the body's
    // foot cut the note's second line through its letters, and no row of the box was among those looked at. A key is
    // a heading: never left last with its figure under the fold.
    const t = part.getBoundingClientRect().top, range = doc.createRange?.(), rows = [...rowsOf(part)].flatMap(el => {
      const line = !!range && !!el.matches?.('.mo-cell > *');
      if (line) range.selectNodeContents(el);
      return [...(line ? range.getClientRects() : [el.getBoundingClientRect()])].map(r => ({ top: r.top - t, bottom: r.bottom - t, leaf: line || !el.querySelector?.(':scope > *:not(span):not(strong):not(svg):not(input):not(small)') || el.matches?.('.versus > div, .picks, p, li, header, .stepper, .c-label, .mc-dest > *'), head: !!el.matches?.('.c-label') || line && el.matches('.mo-k') }));
    });
    const gap = rowGap(h, rows);
    // (v1-polish-1220 A6) a part held at its min-height (frontier.css: an order's body keeps 96 px on a phone held
    // sideways) cannot give the gap up: the bare paper only pushed the foot down (49 px blank at 844 × 390 EN).
    // (fix-demo-march-cutline-1223, D-v1-polish-1220-1) There the row cut by the foot was left cut — the destination's
    // name, 6 px short at 844 × 390 EN. When ROW_GROW_MAX px or less would show it whole, the part's floor rises to that
    // row's foot instead (an inline min-height, taken away again at each settle): the foot under it gives the clear
    // paper above its keys, no line of it
    if (!(gap > 0)) continue;
    if (h - gap < (parseFloat(globalThis.getComputedStyle?.(part).minHeight) || 0) - 0.5) {
      const to = Math.ceil(Math.min(...rows.filter(r => r.leaf && !r.head && r.top < h - 0.5 && r.bottom > h + 0.5).map(r => r.bottom)));
      if (to - h <= ROW_GROW_MAX) part.style.minHeight = `${to}px`;
    } else { part.style.setProperty('--row-gap', `${gap}px`); if (part.dataset && gap >= GAP_MARK_MIN) part.dataset.gap = 'more'; n++; }
  }
  return n;
}
/**
 * Once the reader scrolls such a part, the bare paper left at rest has done its work: it goes, so the part reaches
 * its foot again. It stayed while scrolled — a 95 px hole above the seal, with the row under it cut all the same (the
 * stances compared, the design review of 2026-10-24). True when a gap was taken away.
 */
export function releaseRows(part) {
  if (!part?.dataset || part.dataset.scroll === undefined || !(part.scrollTop > 0)) return false;
  const had = part.style?.getPropertyValue?.('--row-gap');
  if (!had || had === '0px') return false;
  part.style.setProperty('--row-gap', '0px');
  part.dataset.gap = '';
  return true;
}

/**
 * The gap for a part `height` px tall whose rows are `[{top, bottom, leaf, head?}]` (px from its top): from the last
 * whole row to its foot when a leaf row is cut there, else 0. A heading (`head`: a label of what follows) is never
 * left as the last whole row above rows that are not whole: it goes below the fold with them.
 */
export function rowGap(height, rows) {
  let last = 0, cut = false;
  const whole = [];
  for (const r of rows) {
    if (!(r.bottom > r.top)) continue;
    if (r.bottom <= height + 0.5) { if (r.leaf) { last = Math.max(last, r.bottom); whole.push(r); } }
    else if (r.top < height - 0.5 && r.leaf) cut = true;
  }
  const end = whole.find(r => r.bottom === last);
  if (end?.head && rows.some(r => r.bottom > r.top && r.top >= end.bottom - 0.5)) {
    cut = true;
    last = whole.filter(r => !r.head && r.bottom <= end.top + 0.5).reduce((a, r) => Math.max(a, r.bottom), 0);
  }
  const gap = Math.ceil(height - last);
  return cut && last > 0 && gap > 0 && gap <= ROW_GAP_MAX ? gap : 0;
}
