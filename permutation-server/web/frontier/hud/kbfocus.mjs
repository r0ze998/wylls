// The keyboard's place across a drawer write that changes the drawer's view (fix-kb2, LP21 KB-2; loop-play54: after Join
// and after Build the focus fell to <body>, 1/1 and 3/3).
//
// app.mjs `keepState` already finds a focused button again when the drawer is written anew in the SAME view. Join and a
// first Build are not that: Join turns the join sheet into the "First village" card, the first Build turns that card into
// the Village drawer — a new view, so `keepState` (rightly) did not look, and the pressed button left the page with the
// old markup. A press whose button is disabled while its order is on its way loses the focus the same way.
//
// The rule (as fix-loop54-kb `cardFocusKey` / `cardMorph` / `cardRefocus` on the goal card, #460, and app.mjs
// `focusDrawerHead`):
//   1. the control is named by what it does before the write: its tag, its data- attributes, its name/id/type and the
//      form and fold it sits in (`controlKey`). A name that more than one control of the drawer answers to is no name:
//      only the parts that hold the control are carried (fix-462, verify-pr462 F1: the drawer's bare submit buttons —
//      Train, Muster, Garrison … — all read `BUTTON|#`, and "the first of its like" after Train was Muster's "Form": the
//      next Enter sent a Muster order. A press on another control is worse than a focus lost: never a lookalike);
//   2. while the focus is in the drawer, a write of the SAME view is patched into the nodes already on the page
//      (`morphHtml`, the morphdom / idiomorph way, as #460's cardMorph): the focused node — a button, or the part the
//      focus waits on — stays the same node, so no focus event fires and nothing is re-announced (fix-462, verify-pr462
//      F2: #hp-build was written anew about once a second by its countdown and focused again each time, 61–69 focus
//      events a minute with no input);
//   3. after a write, and only when the focus really fell to <body> (its node was replaced or taken away), it is put
//      back ONCE: on the same control when exactly one control answers to its name and can take the focus ("Build" a
//      Farm: the Village drawer has the same Farm "Build"), else on the nearest part of the drawer that held it and is
//      still there (`id`: the build card #hp-build), else on the drawer's body — a part or the body with
//      `tabindex="-1"`: no Tab stop of its own, Tab goes on from there into the new view (after Join: "Choose your first
//      building"), never from the top of the page. A focus already somewhere in the drawer is never moved: a control
//      that comes back enabled later does not pull the focus to itself while the person rests;
//   4. only for the keyboard: after a pointer press nothing is moved (no focus ring after a click), as before;
//   5. (fix-loop57) a part or the body the focus rests on is a group named by its heading or the drawer's title while
//      it is there (`nameRest`): a screen reader says "First village, group", not the drawer's whole text.
// Pure but for the DOM it is given; no module state (app.mjs keeps the name between writes).

const CONTROL = 'button, summary, a[href], input, select, textarea, [tabindex]:not([tabindex="-1"])';

/** The name of a focused control inside `root`: { key, ids, el } — `key` null when the control is not the only one
 *  of the drawer's with that name (then only the parts holding it are carried) —, or null when `el` is no control. */
export function nameControl(el, root) {
  if (!el || !root || el === root || !root.contains?.(el) || !el.matches?.(CONTROL)) return null;
  const k = controlKey(el);
  const key = [...root.querySelectorAll(el.tagName)].filter(y => controlKey(y) === k).length === 1 ? k : null;
  // the parts that hold it, nearest first (a part with an id is one the next markup may have again)
  const ids = [];
  for (let p = el.parentElement; p && p !== root; p = p.parentElement) if (p.id) ids.push(p.id);
  return { key, ids, el };
}

/** What a control does: its tag, its data- attributes (sorted), its name, id and type, and the form and the fold it is
 *  in (a form by its data-form, else its id) — "Train" (form#hp-train) is not "Form" (form#hp-muster). */
export function controlKey(el) {
  const data = Object.entries(el.dataset ?? {}).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([k, v]) => `${k}=${v}`);
  const form = el.closest?.('form');
  const at = form ? form.dataset?.form || form.id || '?' : '';
  const fold = el.closest?.('[data-fold]')?.dataset?.fold ?? '';
  return `${el.tagName}|${data.join('|')}|${el.getAttribute?.('name') ?? ''}#${el.id ?? ''}|${el.getAttribute?.('type') ?? ''}|${at}|${fold}`;
}

/** Whether a control can hold the focus now (connected, enabled, not hidden, laid out, rendered). */
export function canHold(el) {
  if (!el?.isConnected || el.disabled || el.closest?.('[hidden], [inert]')) return false;
  if (el.getClientRects && el.getClientRects().length === 0) return false;
  // (fix-462: Chromium lays out a closed <details>' content under content-visibility: hidden — it has boxes, so
  //  getClientRects answers, but it takes no focus: Train moved behind the closed fold "v-train" was "holdable")
  return typeof el.checkVisibility !== 'function' || el.checkVisibility({ visibilityProperty: true });
}

/**
 * Before a drawer write: the name to carry over it, or null. `was` is the name carried from the write before.
 *  - the focus is on a control in the drawer → that control's name;
 *  - the focus is on the drawer's body or a part this module put it on (waiting there) → `was`;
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
 * After a drawer write: put the focus back by the name (see the rule above) — only when the focus is on <body>. A focus
 * anywhere else (the write kept it, other code placed it, or it waits on a part or the drawer's body) is left where it is.
 * → 'control' | 'part' | 'body' | null, and the name to carry on (its `el` the control found, if any).
 */
export function landFocus(root, name, doc = root?.ownerDocument) {
  if (!root || !name) return { how: null, name: null };
  const a = doc?.activeElement;
  if (a && a !== doc.body) return { how: null, name: root.contains(a) ? (a === root || a.dataset?.kbLand === '1' ? name : nameControl(a, root)) : null };
  // exactly one control answers to the name, or none is taken (never "the first of its like")
  const like = name.key ? [...root.querySelectorAll(name.el?.tagName ?? '*')].filter(y => controlKey(y) === name.key) : [];
  const hit = like.length === 1 ? like[0] : null;
  if (hit && canHold(hit)) {
    hit.focus({ preventScroll: true });
    if (doc.activeElement === hit) return { how: 'control', name: { ...name, el: hit } };
  }
  const part = name.ids.map(id => root.querySelector(`#${CSS_ESCAPE(id)}`)).find(p => p && canHold(p));
  if (part && rest(part, doc)) return { how: 'part', name };
  rest(root, doc, true);
  return { how: 'body', name };
}
/** The focus put on a part or the drawer's body (tabindex -1 while it is there) → whether it took it. */
function rest(to, doc, body = false) {
  const own = to.getAttribute('tabindex') == null;
  if (own) { to.setAttribute('tabindex', '-1'); to.dataset.kbLand = '1'; }
  const named = own && nameRest(to, body);
  to.focus({ preventScroll: true });
  const took = doc?.activeElement === to;
  const back = () => { to.removeAttribute?.('tabindex'); delete to.dataset.kbLand; if (named) { to.removeAttribute?.('role'); to.removeAttribute?.('aria-labelledby'); delete to.dataset.kbName; } };
  // taken back when the focus leaves it: the drawer's body must not become a click target that holds the focus
  if (own && took) to.addEventListener?.('blur', back, { once: true });
  else if (own) back();
  return took;
}
/**
 * (fix-loop57, loop-play57 nit-3) A part or the drawer's body that takes the focus is a plain container: with no role and
 * no name, a screen reader read its whole text as the name of an unnamed group (k5: "Go to the hamlet of Mibourne Next:
 * Guide 5/6: …" after a press; ARIA 1.2 gives a `generic` no name). While the focus rests on it, it is a group named by
 * the title the drawer is named by (#panel aria-labelledby="panel-title": "First village" / 「最初の村」, in the page's
 * language as the title is) — a part by its own heading (the first h2–h4 with an id in it), else by that title too — the way #458
 * named the goal card and the travelers panel by their own titles. `group`, not `region`: the drawer (section#panel) is
 * already the region of that name, and two landmarks of one role and name are one too many (axe landmark-unique). A part
 * that already has a role or a name (the build card section#hp-build, aria-labelledby its head) is left as it is.
 * → whether a name was given (taken back with the tabindex).
 */
function nameRest(to, body) {
  if (['role', 'aria-label', 'aria-labelledby'].some(k => to.getAttribute(k) != null)) return false;
  const head = body ? null : to.querySelector?.('h2[id], h3[id], h4[id]')?.id;
  const title = head || to.parentElement?.closest?.('[aria-labelledby]')?.getAttribute('aria-labelledby');
  if (!title) return false;
  to.setAttribute('role', 'group');
  to.setAttribute('aria-labelledby', title);
  to.dataset.kbName = '1';
  return true;
}

/**
 * (fix-462, verify-pr462 F2) Write `markup` (a string) into `root` by patching the nodes already there, as #460's
 * cardMorph does for the goal card (github.com/patrick-steele-idem/morphdom, github.com/bigskysoftware/idiomorph): a
 * node in both is kept and brought up to the new markup (attributes, text), so the focused node stays the same node. A
 * control is matched only by its `controlKey` (never Train patched into Muster), other elements by tag and id, preferring
 * the same class and the same controls inside; a node holding the focus is never removed to reach a later match. The
 * part the focus waits on keeps the `tabindex` / `data-kb-land` this module gave it. → false without <template>.
 */
export function morphHtml(root, markup, doc = root?.ownerDocument) {
  const t = doc?.createElement?.('template');
  if (!root || !t || !('content' in t)) return false;
  t.innerHTML = markup;
  morphKids(root, t.content, doc.activeElement);
  return true;
}
const CTRL = /^(BUTTON|A|INPUT|SELECT|TEXTAREA|SUMMARY)$/;
function morphPair(a, b) {
  if (a.nodeType !== b.nodeType || a.nodeName !== b.nodeName) return 0;
  if (a.nodeType !== 1) return 2;
  if ((a.getAttribute('id') ?? '') !== (b.getAttribute('id') ?? '')) return 0;
  if (CTRL.test(a.tagName)) return selfKey(a) === selfKey(b) ? 2 : 0;
  if ((a.getAttribute('data-fold') ?? '') !== (b.getAttribute('data-fold') ?? '') || (a.getAttribute('data-form') ?? '') !== (b.getAttribute('data-form') ?? '')) return 0;
  if ((a.getAttribute('class') ?? '') !== (b.getAttribute('class') ?? '')) return 1;
  // the same row only when it holds the same controls (or none)
  const ka = morphKeys(a), kb = morphKeys(b);
  return (!ka.size && !kb.size) || [...ka].some(k => kb.has(k)) ? 2 : 1;   // 2 strong, 1 soft
}
// a control's own part of controlKey (its form and fold are its parents', matched on the way down)
const selfKey = el => { const data = [...el.attributes].filter(x => x.name.startsWith('data-')).map(x => `${x.name}=${x.value}`).sort(); return `${el.tagName}|${data.join('|')}|${el.getAttribute('name') ?? ''}#${el.getAttribute('id') ?? ''}|${el.getAttribute('type') ?? ''}`; };
function morphKeys(n, out = new Set()) {
  for (const c of n.childNodes) if (c.nodeType === 1) { if (CTRL.test(c.tagName)) out.add(selfKey(c)); else morphKeys(c, out); }
  return out;
}
const KEEP = new Set(['tabindex', 'data-kb-land']), KEEP_NAME = new Set(['role', 'aria-labelledby', 'data-kb-name']);
function morphInto(a, b, focus) {
  if (a.nodeType !== 1) { if (a.data !== b.data) a.data = b.data; return; }
  const landed = a.getAttribute('data-kb-land') === '1', named = a.getAttribute('data-kb-name') === '1';
  const keep = name => (landed && KEEP.has(name)) || (named && KEEP_NAME.has(name));   // (fix-loop57: the name given while it rests)
  for (const { name } of [...a.attributes]) if (!b.hasAttribute(name) && !keep(name)) a.removeAttribute(name);
  for (const x of [...b.attributes]) if (a.getAttribute(x.name) !== x.value && !keep(x.name)) a.setAttributeNS(x.namespaceURI, x.name, x.value);
  morphKids(a, b, focus);
  // (an attribute is not the live state: a control bound to the store — data-bind, data-act — shows what the new markup
  //  says, as a new node would; a field the person typed in is keepState's to restore)
  if ((a.tagName === 'INPUT' || a.tagName === 'SELECT') && (a.dataset?.bind || a.dataset?.act)) {
    if (a.type === 'radio' || a.type === 'checkbox') a.checked = a.hasAttribute('checked');
    else if (a.tagName === 'SELECT') { const o = [...a.options].find(x => x.defaultSelected) ?? a.options[0]; if (o && !o.selected) o.selected = true; }
  }
}
function morphKids(a, b, focus) {
  const holds = n => !!focus && (n === focus || (n.nodeType === 1 && !!n.contains?.(focus)));
  const want = [...b.childNodes];
  let o = a.firstChild;
  for (let i = 0; i < want.length; i++) {
    const n = want[i];
    const p = o ? morphPair(o, n) : 0;
    if (p === 2) { morphInto(o, n, focus); o = o.nextSibling; continue; }
    // a later old node that is this one (strong), with nothing holding the focus in between: the ones before it go
    let m = o?.nextSibling ?? null, crosses = !!o && holds(o);
    while (m && morphPair(m, n) !== 2) { crosses ||= holds(m); m = m.nextSibling; }
    if (m && !crosses) { while (o !== m) { const x = o.nextSibling; a.removeChild(o); o = x; } morphInto(o, n, focus); o = o.nextSibling; continue; }
    // the old node like this one (soft), unless a later new node is that old node exactly
    if (p === 1 && !want.slice(i + 1).some(w => morphPair(o, w) === 2)) { morphInto(o, n, focus); o = o.nextSibling; continue; }
    a.insertBefore(n, o);
  }
  while (o) { const x = o.nextSibling; a.removeChild(o); o = x; }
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

// (recs-a11y, owner Q-A11Y-4 (b), loop-play57 nit-2) The drawer's opener. Escape and the drawer's own "Close" put the
// keyboard back on the control that opened the drawer (the dock's tab, the map, the hand's button), not on the map
// canvas or <body>: WAI-ARIA APG dialog / disclosure pattern ("when a dialog closes, focus returns to the element that
// invoked it", https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/), WCAG 2.2 SC 2.4.3 Focus Order.

/** The opener of a drawer that is opening (or changing view): the control the focus is on, outside the drawer — `{ el,
 *  key, tag }` — or `keep` when the focus is inside the drawer (a press there changed its view: the opener stays), or
 *  null (the focus is on <body>: no opener is known). */
export function nameOpener(panel, keep = null, doc = panel?.ownerDocument) {
  const a = doc?.activeElement;
  if (!a || a === doc.body) return keep ?? null;
  if (panel?.contains?.(a)) return keep;
  return { el: a, key: a.matches?.(CONTROL) ? controlKey(a) : null, tag: a.tagName };
}

/** Where the opener is now: the same node if it can hold the focus, else the one control outside the drawer that does
 *  what it did (the dock's keys are written anew at every render), else null — never "the first of its like". */
export function findOpener(name, panel, doc) {
  if (!name) return null;
  if (canHold(name.el) && !panel?.contains?.(name.el)) return name.el;
  if (!name.key || !doc?.querySelectorAll) return null;
  const like = [...doc.querySelectorAll(name.tag)].filter(y => !panel?.contains?.(y) && controlKey(y) === name.key);
  return like.length === 1 && canHold(like[0]) ? like[0] : null;
}
