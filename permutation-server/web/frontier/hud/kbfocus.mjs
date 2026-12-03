// The keyboard's place across a drawer write that changes the drawer's view (fix-kb2, LP21 KB-2; loop-play54: after Join
// and after Build the focus fell to <body>, 1/1 and 3/3).
//
// app.mjs `keepState` already finds a focused button again when the drawer is written anew in the SAME view. Join and a
// first Build are not that: Join turns the join sheet into the "First village" card, the first Build turns that card into
// the Village drawer — a new view, so `keepState` (rightly) did not look, and the pressed button left the page with the
// old markup. A press whose button is disabled while its order is on its way loses the focus the same way.
//
// The rule (as fix-loop54-kb `cardFocusKey` / `cardRefocus` on the goal card, #460, and app.mjs `focusDrawerHead`):
//   1. the control is named by what it does before the write (tag + its data- attributes, and its place among its like);
//   2. after the write, the same control takes the focus again when it is there and can take it ("Build" a Farm: the
//      Village drawer has the same Farm "Build");
//   3. else the nearest part of the drawer that held it and is still there (`id`: the build card #hp-build), else the
//      drawer's body — each `tabindex="-1"`: no Tab stop of its own, Tab goes on from there into the new view (after Join:
//      "Choose your first building"), never from the top of the page;
//   4. only for the keyboard: after a pointer press nothing is moved (no focus ring after a click), as before.
// Pure but for the DOM it is given; no module state (app.mjs keeps the name between writes).

const CONTROL = 'button, summary, a[href], input, select, textarea, [tabindex]:not([tabindex="-1"])';

/** The name of a focused control inside `root`: { key, nth, ids } — or null when `el` is no control of `root`'s. */
export function nameControl(el, root) {
  if (!el || !root || el === root || !root.contains?.(el) || !el.matches?.(CONTROL)) return null;
  const key = controlKey(el);
  const nth = [...root.querySelectorAll(el.tagName)].filter(y => controlKey(y) === key).indexOf(el);
  // the parts that hold it, nearest first (a part with an id is one the next markup may have again)
  const ids = [];
  for (let p = el.parentElement; p && p !== root; p = p.parentElement) if (p.id) ids.push(p.id);
  return { key, nth, ids, el };
}

/** What a control does: its tag and its data- attributes (sorted), else its name/id/label. */
export function controlKey(el) {
  const data = Object.entries(el.dataset ?? {}).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([k, v]) => `${k}=${v}`);
  return `${el.tagName}|${data.length ? data.join('|') : `${el.getAttribute?.('name') ?? ''}#${el.id ?? ''}`}`;
}

/** Whether a control can hold the focus now (connected, enabled, not hidden, laid out). */
export function canHold(el) {
  if (!el?.isConnected || el.disabled || el.closest?.('[hidden], [inert]')) return false;
  return !el.getClientRects || el.getClientRects().length > 0;
}

/**
 * Before a drawer write: the name to carry over it, or null. `was` is the name carried from the write before.
 *  - the focus is on a control in the drawer → that control's name;
 *  - the focus is on the drawer's body or a part this module put it on (waiting for the control to come back) → `was`;
 *  - the focus fell to <body> because the page took its control away (removed, disabled, hidden) → `was`;
 *  - anything else (the focus is elsewhere; the person moved it) → null.
 */
export function carryName(root, was, doc = root?.ownerDocument) {
  if (!root) return null;
  const a = doc?.activeElement;
  if (a && a !== doc.body && root.contains(a)) {
    if (a === root || a.dataset?.kbLand === '1') return was;
    return nameControl(a, root) ?? was;
  }
  if ((!a || a === doc?.body) && was && !canHold(was.el)) return was;
  return null;
}

/**
 * After a drawer write: put the focus back by the name (see the rule above). Does nothing when the focus already sits on
 * something other than <body> (the write kept it, or other code placed it).
 * → 'control' | 'part' | 'body' | null, and the name to carry on (its `el` the control found, if any).
 */
export function landFocus(root, name, doc = root?.ownerDocument) {
  if (!root || !name) return { how: null, name: null };
  const a = doc?.activeElement;
  if (a && a !== doc.body && a !== root && a.dataset?.kbLand !== '1') return { how: null, name: root.contains(a) ? nameControl(a, root) : null };
  const like = [...root.querySelectorAll(name.el?.tagName ?? '*')].filter(y => controlKey(y) === name.key);
  const hit = like[Math.max(0, name.nth)] ?? like[0];
  if (hit && canHold(hit)) {
    hit.focus({ preventScroll: true });
    if (doc.activeElement === hit) return { how: 'control', name: { ...name, el: hit } };
  }
  if (a && a !== doc.body) return { how: null, name };   // already waiting on a part or the body
  const part = name.ids.map(id => root.querySelector(`#${CSS_ESCAPE(id)}`)).find(p => p && canHold(p));
  const to = part ?? root;
  if (to.getAttribute('tabindex') == null) {
    to.setAttribute('tabindex', '-1'); to.dataset.kbLand = '1';
    // taken back when the focus leaves it: the drawer's body must not become a click target that holds the focus
    to.addEventListener?.('blur', () => { to.removeAttribute?.('tabindex'); delete to.dataset.kbLand; }, { once: true });
  }
  to.focus({ preventScroll: true });
  return { how: part ? 'part' : 'body', name };
}

const CSS_ESCAPE = s => (globalThis.CSS?.escape ? globalThis.CSS.escape(s) : String(s).replace(/[^\w-]/g, c => `\\${c}`));

/**
 * The last way the person moved: 'key' or 'pointer' (a capturing listener on the document). A Tab, Enter or Space is
 * the keyboard; a pointer press is not. Before any input: null (nothing is moved).
 */
export function trackModality(doc = globalThis.document) {
  let last = null;
  doc?.addEventListener?.('keydown', e => { if (!e.isComposing) last = 'key'; }, true);
  doc?.addEventListener?.('pointerdown', () => { last = 'pointer'; }, true);
  return () => last;
}
