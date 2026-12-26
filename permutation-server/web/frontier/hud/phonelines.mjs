// A phone DURING PLAY — the parts of the walletless demo's phone-play rules (owner r0ze 2026-12-11 02:02 Q-LP89-1 (a),
// 03:26 Q-PP-1..4 (a); PR #707) that are not about its goal card or its camps, so that the live shared map (devnet page,
// local play) and the demo run the SAME code (v1-live-phone-hud, Public Persistent World v1 pillar 5b):
//   - the one-line notices that leave by themselves after ~4 s (they stay in More → Notifications), and
//   - on a phone held sideways with the sheet layout (667x375 …), the village bar and the resting plate as ONE row.
// The demo loads this through its own phone chunk (permutation-gateway/demo/src/phoneplay.mjs, which re-exports it); the
// live page through hud/livehud.mjs (a lazy chunk, never in the demo). The CSS is frontier.css's "phone during play" block.
// Both mark the page the same way: <body class="dpl-play"> while the viewer plays, <body class="dpl-sideways-ok"> while a
// phone held sideways is laid out sideways. Layout only: nothing is saved, nothing is sent.
import { FS as PAGE_FS } from '../fstate.mjs';

// a phone held sideways: touch, landscape, short. A tablet (768+ px high) and a desktop (a fine pointer) never match.
// (mirrors demo/src/phonelayout.mjs SIDEWAYS / SIDE_SHEET — web-frontier-live-phone-hud.test.mjs pins the two equal)
export const SIDEWAYS = '(orientation: landscape) and (max-height: 500px) and (pointer: coarse)';
/** The same phone with the page's phone layout (the resting sheet at the foot): 759 px wide and narrower. */
export const SIDE_SHEET = `${SIDEWAYS} and (max-width: 759px)`;

const narrow = () => !!globalThis.matchMedia?.('(max-width: 759px)').matches;
// (phone-play, owner r0ze 2026-12-11 02:02 Q-LP89-1 (a): "on phones the goal strip stays 1 row during play, notices show as
// 1-line toast auto-hiding after ~4s (kept in bell), sideways village bar = 1 row"; loop-play89 LP89-4)
// a notice during play: ONE line — its mark, its sentence (ending in "…"), its × — for LINE_MS, then it leaves by itself
// (lineToasts below; it stays in More → Notifications). A tap on the line shows the whole card (its "View" …) and it no
// longer leaves by itself. The order's own status, a refusal and a read's progress keep their cards (lineRule 'asis').
// (WCAG 2.2 SC 2.3.3 / the page's own calm mode: with reduced motion the line neither slides in nor out)
// sideways during play (the sheet layout, 667x375 …): the village bar is ONE row of buttons — icon and word, 44 px; the
// figures, the reasons and the note are in each button's card — as in the first look (frontier.css body.opening-low,
// Q-FO-1 (a)), now for the whole game
// (Q-PP-3 (a), owner r0ze 2026-12-11 03:26: sideways at rest the bottom plate too is ONE row — the village's name (its
// "attack may come" mark stays; the nation line, the clock and the survey count are in the Village tab) and the guide's
// row beside it)
// (the rules are frontier.css's "phone during play" block: the live page's CSP (style-src 'self') takes no style element)

let startedOn = null;
/** Once per page: the taps and the keyboard's focus on a one-line notice, and the first pass. */
export function startPhoneLines(doc = globalThis.document) {
  if (!doc?.head || startedOn === doc) return;
  startedOn = doc;
  // (Q-LP89-1 (a)) a tap on a one-line notice shows its whole card; it then stays until closed
  doc.addEventListener('click', e => { if (lineTap(e.target)) lineToasts(doc); }, true);
  // (and so does the keyboard's focus coming into it — Tab reaches its × —: its "View" is then a Tab away, and a card
  //  that holds the focus is never taken away; WCAG 2.2 SC 2.1.1 Keyboard, SC 2.2.1 Timing Adjustable)
  doc.addEventListener('focusin', e => { if (e.target?.matches?.(':focus-visible') && lineTap(e.target, true)) lineToasts(doc); }, true);
  lineToasts(doc);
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
 * are held (a march is composed), the page is hidden, a sheet or a card lies over it (WCAG 2.2 SC 2.2.1: the reader can stop the limit; no focus is lost
 * to a card that leaves). `stay`: a rule of 'stay' never leaves by itself. Pure.
 */
export const lineDue = (since, now, { open = false, busy = false, stay = false } = {}) => !open && !busy && !stay && Number.isFinite(since) && now - since >= LINE_MS;
const lineState = { since: new Map(), open: new Set(), timer: null, watching: null, placed: null };
/** (p3-phonelines-phone-readability-1225) What lies over the notices on a phone: a sheet, the village bar, a card of the bar. */
const COVERS = '#panel, #hand, #hand-pop';
/** Whether one of them lies over the middle of `node` now: it cannot be read, so its time stands still (lineToasts `busy`). */
function covered(node, doc) {
  if (typeof node.getBoundingClientRect !== 'function' || typeof doc.elementFromPoint !== 'function') return false;
  const r = node.getBoundingClientRect();
  return r.width > 0 && !!doc.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2)?.closest?.(COVERS);
}
const GAP = 8;
/**
 * (p3-phonelines-phone-readability-1225) A phone held sideways with the sheet layout, the live map: where the notice stands
 * (`y`, px) when its box (`top`, `h` high) meets what stands at the foot (`low`: the top of the village bar or of the
 * resting sheet). It ends GAP above that: under the turn dial (`under`: the first free px there) when it fits, else beside
 * the dial, from the top bar's foot (`head`) down, and one still too tall is `cap` px high there and scrolls inside, as at
 * 844 x 390 (hud/livehud.mjs sideCap). null: it is clear as it is, or not even a finger's 44 px are free. Pure.
 */
export function sideLift({ top, h, low, under, head }) {
  if (top + h <= low) return null;
  if (low - GAP - h >= under) return { y: Math.floor(low - GAP - h), beside: false, cap: 0 };
  const y = Math.ceil(Math.max(head, low - GAP - h)), room = Math.floor(low - y);
  return room < 44 ? null : { y, beside: true, cap: h > room ? room : 0 };
}
/**
 * The live map's notice on such a phone, kept in sight: at 667 x 375 it stood at y 162–212 with the village bar at 158–317,
 * so it was never seen (no z-index lifts it: the bar is outside `main`). It stands between the map's keys at the two sides.
 * While a card of the bar or a sheet is open it waits behind it (`covered`). The demo places its own
 * (demo/src/phonelayout.mjs placeNotices).
 */
function placeSide(feed, first, doc, on) {
  const was = lineState.placed, scrolled = first?.scrollTop ?? 0;
  if (was) { for (const k of ['translate', 'marginLeft', 'marginRight']) was.feed.style[k] = ''; was.first.style.maxHeight = was.first.style.overflowY = ''; lineState.placed = null; }
  if (!on || !first || PAGE_FS.sample?.demo || !globalThis.matchMedia?.(SIDE_SHEET).matches || doc.body.dataset.drawer === 'open') return;
  // (Safari has checkVisibility from 17.4 on, and an iPhone 8, whose screen this is, ends before it: there the style is asked. Without a box it is out below)
  const seen = e => e.checkVisibility?.({ visibilityProperty: true }) ?? globalThis.getComputedStyle?.(e).visibility !== 'hidden';
  const boxes = q => [...doc.querySelectorAll(q)].filter(seen).map(e => e.getBoundingClientRect()).filter(r => r.width > 0 && r.height > 0);
  const f = feed.getBoundingClientRect(), low = Math.min(...boxes('#panel, #hand').map(r => r.top)), dial = boxes('#bell-pill')[0];
  if (!dial || !Number.isFinite(low) || !f.height || f.bottom <= low || boxes('#hand-pop').length) return;
  const foot = (q, gap) => Math.max(0, ...boxes(q).map(r => r.bottom)) + gap, banner = foot('#stale-banner, #error-line', GAP);
  const under = Math.max(banner, foot('#bell-pill, #bell-pill *', GAP)), head = Math.max(banner, foot('.topbar > .plaque', 2));
  const keys = boxes('.hud-tl button, .map-tools button'), mid = (f.left + f.right) / 2;
  const left = Math.max(f.left, ...keys.filter(r => r.right < mid).map(r => r.right + GAP)), right = Math.min(f.right, ...keys.filter(r => r.left > mid).map(r => r.left - GAP));
  lineState.placed = { feed, first };
  // (its height is read at the width it would have: narrower, an opened card may take a line more)
  const at = r => { feed.style.marginLeft = `${Math.ceil(left - f.left)}px`; feed.style.marginRight = `${Math.ceil(f.right - r)}px`; return sideLift({ top: f.top, h: feed.getBoundingClientRect().height, low, under, head }); };
  let p = at(right);
  if (p?.beside) p = at(Math.min(right, dial.left - GAP));
  if (!p) { feed.style.marginLeft = feed.style.marginRight = ''; return; }
  feed.style.translate = `0 ${p.y - Math.round(f.top)}px`;
  if (p.cap) { first.style.maxHeight = `${p.cap}px`; first.style.overflowY = 'auto'; if (first.scrollTop !== scrolled) first.scrollTop = scrolled; }
}
/** (phone-play) A tap on a one-line notice's words or mark (not its ×) — or, with `focus`, the keyboard's focus on any of its controls: its key is marked open. → whether it was one. */
function lineTap(target, focus = false) {
  const node = target?.closest?.('#feed > .toast[data-dpl-line]');
  if (!node || (!focus && target.closest('button, a'))) return false;
  lineState.open.add(node.dataset.key);
  return true;
}
/** Whether the phone's play rules stand now: the page sets <body class="dpl-play"> while the viewer plays, on a phone
 *  (the demo: goalhud.mjs, from Join on — after the result too, Q-PP-4 (a), owner r0ze 2026-12-11 03:26: "After the result
 *  ("Keep looking"): keep the 1-line notices and sideways 1-row bars too"; the live page: hud/livehud.mjs, while the viewer
 *  holds a village). */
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
  placeSide(feed, first, doc, on);
  clearTimeout(lineState.timer); lineState.timer = null;
  if (!on || !first?.hasAttribute('data-dpl-line')) return;
  const key = first.dataset.key, busy = feed.hasAttribute('data-dpl-hold') || doc.hidden === true || first.matches?.(':hover') || first.contains(doc.activeElement) || covered(first, doc);
  // (while it is busy its time stands still: it gets its whole LINE_MS again afterwards)
  if (busy || !lineState.since.has(key)) lineState.since.set(key, now);
  if (lineDue(lineState.since.get(key), now, { busy, stay: first.getAttribute('data-dpl-line') === 'stay' })) {
    lineState.since.delete(key);
    first.querySelector('.toast-x')?.click();
    return;
  }
  if (first.getAttribute('data-dpl-line') !== 'stay') lineState.timer = setTimeout(() => lineToasts(doc), busy ? 500 : Math.max(60, LINE_MS - (now - lineState.since.get(key)) + 20));
}
