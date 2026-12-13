// The walletless demo's LOAD COVER (fix-loop43, loop-play43 nit-2): for the first ~2.5 s after load the page built its
// first screen in view — "Reading the record…", for a frame the map HUD ("You have not joined a nation [Choose a
// nation]", World, Start over, the minimap), then the nations sheet sliding up while the map zoomed out and re-centred in
// steps. Nothing a player could press moved twice, but what was drawn moved. Now a plain cover (build.mjs writes it into
// the game page's HTML, so it is there from the first paint: the page's colour, the mark and "Opening the world…") stands
// over the page until the first screen has come to rest, and goes in one step: what the player first sees is the screen
// as it stays. The page underneath is the real one, unchanged; the cover never waits for anything but the page itself.
//
// When it goes (coverStep, pure): the page has read its record (FS.playReady) or failed to (FS.error: the error must be
// seen), the map's camera is not travelling, and the layout — the drawer, the rail, the goal card, the dock, the camera's
// drawn view, and (fix-trav-label-shift) the Travelers / Relations buttons with the plates they step round — has been the
// same for COVER_STILL painted frames in a row, with no placement of the buttons owed. At the latest after COVER_MAX_MS
// whatever stands.

export const COVER_ID = 'demo-cover';
export const COVER_STILL = 10;
export const COVER_MAX_MS = 8000;

/** One painted frame: `s` the state so far (null at first), `f` what the frame shows. → `{s, lift}`. Pure. */
export function coverStep(s, { ready = false, moving = false, key = '', now = 0 } = {}) {
  const t0 = s?.t0 ?? now;
  const still = s && s.key === key ? s.still + 1 : 0;
  const next = { t0, key, still };
  const lift = now - t0 >= COVER_MAX_MS || (!!ready && !moving && still >= COVER_STILL);
  return { s: next, lift };
}

/** The cover's words in the page's language (the same choice lang.mjs makes: ?lang=, then the saved one, then the browser's). */
export function coverWords(lang) {
  return lang === 'ja' ? '世界をひらいています…' : 'Opening the world…';
}

/** The cover's HTML and style for build.mjs (static: written into the game page right after <body>). */
export function coverHtml() {
  const style = `<style id="${COVER_ID}-css">#${COVER_ID}{position:fixed;inset:0;z-index:2147483000;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;background:#10221f;color:#e8dfc8;font:var(--t3,17px) var(--ui,system-ui,sans-serif);pointer-events:auto;animation:${COVER_ID}-off 0s ${COVER_MAX_MS + 1000}ms forwards}@keyframes ${COVER_ID}-off{to{visibility:hidden;pointer-events:none}}#${COVER_ID} img{width:56px;height:56px;opacity:.9}#${COVER_ID}[hidden]{display:none}#${COVER_ID}:focus{outline:none}</style>`;
  // (the CSS animation hides the cover by itself COVER_MAX_MS + 1 s after the first paint even if no script of the page runs:
  //  a page that fails to start shows its own state, never a cover for ever)
  // (the page under the cover is NOT hidden — it lays itself out and frames its camera as it would in view: hud/insets.mjs
  //  skips `visibility: hidden` parts, so a hidden page framed the map only after the cover went. The inline script takes
  //  the cover away at the latest time even if the page bundle never runs; a test that reads what is under a point waits
  //  for the cover first — window.__wyllsDemoCover.lifted, or no #demo-cover)
  // (the cover takes every tap while it stands, so nothing unseen is pressed; the page's OWN placement hit tests look
  //  through it — underCover below, travelhud.mjs mapUnder, camphud.mjs — so the Travelers and Relations buttons and the
  //  camp markers are placed under the cover as without one: verify-pr408 saw them come 10–190 ms after it went)
  // (the words are filled by the inline script below before the first paint; the English ones stand without script)
  // (a11y-audit A11Y-7: and <html lang> with them — the game page is written lang="ja" and lang.mjs set the player's language
  //  only once the bundle ran, so an English cover was read as Japanese until then: WCAG 2.2 SC 3.1.1. The same choice as
  //  lang.mjs detectLang, which sets the same value again)
  const script = `<script>(function(){try{var q=new URLSearchParams(location.search).get('lang'),s=null;try{s=localStorage.getItem('ps-lang')}catch(e){}var l=q==='ja'||q==='en'?q:s==='ja'||s==='en'?s:String(navigator.language||'').toLowerCase().indexOf('ja')===0?'ja':'en';try{document.documentElement.lang=l}catch(e){}var p=document.getElementById('${COVER_ID}-text');if(p)p.textContent=l==='ja'?${JSON.stringify(coverWords('ja'))}:${JSON.stringify(coverWords('en'))};setTimeout(function(){var c=document.getElementById('${COVER_ID}');if(c)c.remove();},${COVER_MAX_MS + 1000});}catch(e){}})();</script>`;
  // (fix-cover-keyboard: the keyboard, focus and assistive-tech half of `inert` — coverFence below, started by the same
  //  inline script so it holds from the first paint even if the bundle never runs; the cover takes the focus (tabindex -1)
  //  and gives it back when it goes)
  const fence = `<script>(${coverFence})(window,document,document.getElementById('${COVER_ID}'));</script>`;
  return `${style}<div id="${COVER_ID}" role="status" aria-live="polite" tabindex="-1"><img src="art/ui/logo.svg" alt="" aria-hidden="true"><p id="${COVER_ID}-text">${coverWords('en')}</p></div>${script}${fence}\n`;
}

/**
 * The KEYBOARD FENCE of the load cover (fix-cover-keyboard, verify-pr408b §3): while the cover stands, taps reach only the
 * cover, but the keyboard went on to the page under it — Tab focused Travelers, Relations and the nation picker, and
 * Enter / Space pressed them. The standard tool is `inert` on the covered part (WHATWG HTML §6.3 "Inert subtrees",
 * https://html.spec.whatwg.org/multipage/interaction.html#inert-subtrees; MDN "inert"): no focus, no click, out of the
 * accessibility tree. It cannot be used here: the same section says "hit-testing must act as if the 'pointer-events' CSS
 * property were set to 'none'", so `elementsFromPoint` no longer sees the map's canvas (checked in Chromium), and the
 * placement hit tests that look through the cover (topUnderCover, travelhud.mjs mapUnder, camphud.mjs) would place the
 * Travelers and Relations buttons and the camp markers only after the cover went — the pop-in #408 fixed. So this is
 * inert's other half, by hand, while the cover is in the page (and after that nothing):
 *  - focus: the cover takes it (tabindex -1, no ring); anything under it that takes the focus (a script's focus()) sends it
 *    back to the cover and is remembered: it gets the focus when the cover goes (else the focus stays where it was, the body);
 *  - keys: keydown / keypress / keyup never reach the page's own listeners (window, capture, first registered: the inline
 *    script runs before any of the page's), and Tab, Enter, Space, the arrows… do nothing; with Ctrl / ⌘ / Alt or an F key
 *    the browser's own shortcut still works (reload, find, zoom);
 *  - activation: a click, a submit or a menu whose target is not the cover (one a key, a screen reader or a script makes —
 *    a finger or a mouse reaches only the cover) is stopped;
 *  - assistive tech: every part of the page beside the cover is aria-hidden and aria-busy (unless the page already set
 *    them, or sets them meanwhile: then they stay the page's), so a screen reader reads only the cover — role="status",
 *    a polite live region (WAI-ARIA 1.2 #status, #aria-busy) — and gets the page back, whole, when it goes.
 * `release()` (idempotent) ends it: startLoadCover's lift, and the inline script's latest-time removal. Self-contained:
 * build.mjs writes its source into the page (coverHtml), so it uses nothing from outside itself.
 */
export function coverFence(win, doc, cover) {
  if (!cover || win.__wyllsCoverFence) return win.__wyllsCoverFence ?? null;
  const cap = { capture: true }, marked = [];
  let on = true, want = null;
  const inside = t => !!t && typeof t.nodeType === 'number' && (t === cover || cover.contains(t));
  const covered = () => on && cover.isConnected && !cover.hidden;
  const key = e => {
    if (!covered()) return;
    e.stopImmediatePropagation();
    if (!e.ctrlKey && !e.metaKey && !e.altKey && !/^F\d+$/.test(e.key || '')) e.preventDefault();
  };
  const act = e => { if (covered() && !inside(e.target)) { e.preventDefault(); e.stopImmediatePropagation(); } };
  const focus = e => {
    if (!covered() || inside(e.target)) return;
    if (e.target && e.target !== doc.body && typeof e.target.focus === 'function') want = e.target;
    try { cover.focus({ preventScroll: true }); } catch (x) {}
  };
  const KEYS = ['keydown', 'keypress', 'keyup'], ACTS = ['click', 'dblclick', 'auxclick', 'contextmenu', 'submit'];
  for (const t of KEYS) win.addEventListener(t, key, cap);
  for (const t of ACTS) win.addEventListener(t, act, cap);
  win.addEventListener('focusin', focus, cap);
  // (aria-hidden / aria-busy on the page's parts beside the cover, as the parser and the page add them; a part whose
  //  attribute the page writes meanwhile is the page's: the fence does not take it back)
  const owned = typeof MutationObserver === 'function' ? new MutationObserver(rs => { for (const r of rs) for (const m of marked) if (m.el === r.target) m[r.attributeName] = false; }) : null;
  const mark = el => {
    if (!on || !el || el.nodeType !== 1 || el === cover || /^(SCRIPT|STYLE|LINK|TEMPLATE|NOSCRIPT)$/.test(el.tagName)) return;
    const m = { el, 'aria-hidden': !el.hasAttribute('aria-hidden'), 'aria-busy': !el.hasAttribute('aria-busy') };
    if (!m['aria-hidden'] && !m['aria-busy']) return;
    if (m['aria-hidden']) el.setAttribute('aria-hidden', 'true');
    if (m['aria-busy']) el.setAttribute('aria-busy', 'true');
    marked.push(m);
    owned?.observe(el, { attributes: true, attributeFilter: ['aria-hidden', 'aria-busy'] });
  };
  const body = cover.parentNode;
  for (const el of Array.from(body?.children ?? [])) mark(el);
  const added = typeof MutationObserver === 'function' && body ? new MutationObserver(rs => { for (const r of rs) for (const n of r.addedNodes) mark(n); }) : null;
  added?.observe(body, { childList: true });
  try { cover.focus({ preventScroll: true }); } catch (x) {}
  const release = () => {
    if (!on) return;
    added?.takeRecords(); added?.disconnect();
    if (owned) { for (const r of owned.takeRecords()) for (const m of marked) if (m.el === r.target) m[r.attributeName] = false; owned.disconnect(); }
    on = false;
    for (const t of KEYS) win.removeEventListener(t, key, cap);
    for (const t of ACTS) win.removeEventListener(t, act, cap);
    win.removeEventListener('focusin', focus, cap);
    for (const m of marked) for (const a of ['aria-hidden', 'aria-busy']) if (m[a]) m.el.removeAttribute(a);
    const was = doc.activeElement;
    if (want && want.isConnected && (was === cover || was === doc.body || !was)) { try { want.focus({ preventScroll: true }); } catch (x) {} }
    else if (was === cover) { try { cover.blur(); } catch (x) {} }
  };
  win.__wyllsCoverFence = { release, get on() { return on; } };
  // (the latest time, as the inline cover script: COVER_MAX_MS + 1 s; a cover taken away any other way ends it too)
  win.setTimeout(release, 9000);
  return win.__wyllsCoverFence;
}

/** Whether `e` is the load cover or inside it: a placement hit test looks through it (verify-pr408 D-1). Pure. */
export const inCover = e => !!e && (e.id === COVER_ID || !!e.closest?.(`#${COVER_ID}`));

/** The topmost element at (x, y) other than the load cover (`doc.elementFromPoint` that looks through the cover): one
 *  elementFromPoint as before, and the whole stack only while the cover is the one on top. */
export function topUnderCover(doc, x, y) {
  const top = doc?.elementFromPoint ? doc.elementFromPoint(x, y) : null;
  if (!inCover(top)) return top;
  return doc.elementsFromPoint ? doc.elementsFromPoint(x, y).find(e => !inCover(e)) ?? null : null;
}

/** topUnderCover that also looks through the overlay layers `sel` (prep-503hit, Q-503HIT-3: a camp tent's hit test looks through
 *  the travelers' markers — they walk over the map — so a tent under one is placed, not popped in once it walked off). */
export function topUnderLayers(doc, x, y, sel) {
  const top = topUnderCover(doc, x, y);
  if (!top?.closest?.(sel)) return top;
  return doc.elementsFromPoint ? doc.elementsFromPoint(x, y).find(e => !inCover(e) && !e.closest?.(sel)) ?? null : null;
}

const r = n => Math.round(n);
const rectKey = el => { if (!el || !el.getClientRects().length) return '-'; const b = el.getBoundingClientRect(); return `${r(b.left)},${r(b.top)},${r(b.width)},${r(b.height)}`; };

/** (fix-trav-label-shift) The map's own buttons placed by a hit test — Travelers, Relations (travelhud.mjs placeList): what a
 *  frame shows of them ('-' while not placed: they stand `visibility: hidden` until then), the chip or the full words. */
export const PLACED_IDS = Object.freeze(['demo-trav-list', 'demo-rel-btn']);
const placedKey = el => {
  if (!el || !el.getClientRects().length || !el.classList?.contains('placed')) return '-';
  return `${rectKey(el)}${el.classList.contains('compact') ? 'c' : ''}`;
};
/** (fix-trav-label-shift) The plates the buttons step round on an upright phone (travelhud.mjs `plates`, owner Q-503B2-1 (b)):
 *  the towns' flags, the great-work sites' pins, the unexplored marker — where goalhud.mjs placeFlags wrote them (their own
 *  style: no layout read). Not the caravans: they are on the road all game, and the buttons do not read them. */
const platesKey = doc => { const out = []; for (const e of doc.querySelectorAll?.('#demo-castles > .demo-castle') ?? []) out.push(`${e.style.left}${e.style.top}`); return out.join(''); };

/** What a frame shows, for coverStep: the drawn layout of the parts that moved during load, and the camera.
 *  (fix-trav-label-shift: and the Travelers / Relations buttons and the plates they step round — the buttons were placed
 *   before the last plate stood, the cover went on the 10 still frames of everything else, and its own removal woke
 *   their placer: they jumped in the first frames the player saw, CI smoke-steady S0 390x844 en) */
export function frameKey(doc = globalThis.document, cam = globalThis.__wyllsMap?.cam) {
  const parts = ['panel', 'rail', 'demo-goal', 'tabs', 'minimap'].map(id => rectKey(doc.getElementById(id)));
  const v = cam?.drawn;
  parts.push(doc.body?.dataset.drawer ?? '', v ? `${r(v.x)},${r(v.y)},${v.zoom.toFixed(4)}` : '-');
  for (const id of PLACED_IDS) parts.push(placedKey(doc.getElementById(id)));
  parts.push(platesKey(doc));
  return parts.join('|');
}

/** (fix-trav-label-shift) Whether a placement of the buttons is still owed: travelhud.mjs placeList places at most every
 *  200 ms and marks the button (`_placeDue`, a property: no page change) while a pass waits for that time — longer than
 *  COVER_STILL frames, so the cover could go between the change and the pass that answers it. Counted as moving. */
export const placeDue = (doc = globalThis.document) => PLACED_IDS.some(id => !!doc?.getElementById?.(id)?._placeDue);

/**
 * (prep-503hit, ★ answer to Q-503HIT-1 — awaiting r0ze: nothing moves after the load cover lifts) THE LIFT IS NOT A HOVER.
 * A mouse resting where the nation banners stand when the cover goes gets `pointerover` / `mouseover` from the browser
 * itself (the element under it changed, the pointer did not move): the page took that as the banner looked at
 * (app.mjs mountNationFocus → `wylls:nation-focus`) and flew the map to that nation right after the lift — and on an
 * upright phone the town plates then moved under the Travelers button, which must leave them (Q-503B2-1 (b)): it jumped
 * (test-gaps-25-cover C). From the cover's going until the pointer really moves (a move to another point, a press, a
 * touch, the wheel, a key), those boundary events stop at the window. Runs whether the page's watcher or anything else
 * takes the cover away (a test holding it). `pos` of a pointer event → [x, y]; pure parts are `liftHover` below.
 */
export function liftHover(state, ev) {
  // state: {gone, at: [x, y] | null, armed}; ev: {type, x, y, cover} (cover: the cover still in the page). → {state, stop}
  const s = { ...state };
  const moveLike = ev.type === 'pointermove' || ev.type === 'mousemove';
  const press = /^(pointerdown|mousedown|touchstart|wheel|keydown)$/.test(ev.type);
  if (ev.cover) { if (moveLike || press) s.at = [ev.x, ev.y]; return { state: s, stop: false }; }
  if (!s.gone) { s.gone = true; s.armed = true; }
  if (!s.armed) return { state: s, stop: false };
  if (press || (moveLike && !(s.at && s.at[0] === ev.x && s.at[1] === ev.y))) { s.armed = false; return { state: s, stop: false }; }
  if (moveLike) return { state: s, stop: false };
  return { state: s, stop: /^(pointerover|mouseover|pointerenter|mouseenter)$/.test(ev.type) };
}
export function startLiftHoverGuard(win = globalThis, doc = globalThis.document) {
  const cover = doc?.getElementById?.(COVER_ID);
  if (!cover || win.__wyllsLiftHover) return;
  let st = { gone: false, at: null, armed: false };
  const on = e => {
    const r = liftHover(st, { type: e.type, x: Math.round(e.clientX ?? -1), y: Math.round(e.clientY ?? -1), cover: cover.isConnected && !cover.hidden });
    st = r.state;
    if (r.stop) e.stopImmediatePropagation();
    if (st.gone && !st.armed) { for (const t of TYPES) win.removeEventListener(t, on, CAP); win.__wyllsLiftHover = 'done'; }
  };
  const TYPES = ['pointermove', 'mousemove', 'pointerdown', 'mousedown', 'touchstart', 'wheel', 'keydown', 'pointerover', 'mouseover', 'pointerenter', 'mouseenter'], CAP = { capture: true, passive: true };
  for (const t of TYPES) win.addEventListener(t, on, CAP);
  win.__wyllsLiftHover = 'on';
}

/** Watch the page and take the cover away once the first screen rests (see above). Idempotent; no cover, nothing to do. */
export function startLoadCover({ FS, doc = globalThis.document, now = () => performance.now() } = {}) {
  const cover = doc?.getElementById?.(COVER_ID);
  if (!cover || cover.hidden || cover.dataset.watched) return;
  cover.dataset.watched = '1';
  let s = null, done = false;
  const lift = () => {
    if (done) return; done = true;
    cover.hidden = true;
    cover.remove();
    doc.getElementById(`${COVER_ID}-css`)?.remove();
    // (the keyboard, the focus and assistive tech come back with the page: coverFence)
    globalThis.__wyllsCoverFence?.release?.();
    globalThis.__wyllsDemoCover = { lifted: now() };
  };
  const tick = () => {
    if (done) return;
    const cam = globalThis.__wyllsMap?.cam;
    const out = coverStep(s, { ready: !!FS?.playReady || !!FS?.error, moving: !!cam?.moving || !!globalThis.__wyllsMap?.reachFly || placeDue(doc), key: frameKey(doc, cam), now: now() });
    s = out.s;
    if (out.lift) lift(); else requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  // (a hidden tab paints no frames: the cover still goes at the latest time)
  setTimeout(lift, COVER_MAX_MS + 500);
}
