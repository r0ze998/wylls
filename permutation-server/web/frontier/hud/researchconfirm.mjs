// (v1-li5-research, owner Q-LI-1 (a) 2026-12-20 07:24, keeping Q-CORNER-1 (a)) The research pledge's centred confirm on a
// wide screen: the village sheet lists the research rows (hud/research.mjs villageResearchCard, as a phone does) and the
// row's 「差し出す」 press opens its confirm as a modal dialog (role="dialog" aria-modal="true", over a backdrop). This is
// the dialog's keyboard and focus part, after the WAI-ARIA Authoring Practices "Dialog (Modal)" pattern
// (https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/):
//   - on open the focus goes into the dialog, on its least destructive control (Cancel: a pledge never comes back);
//   - Tab and Shift+Tab stay inside it (wrap at the ends);
//   - Escape cancels (as × and a press on the backdrop do: all three are the card's own research-cancel button);
//   - on close the focus goes back to the row's 「差し出す」 button that opened it (after a pledge, once that button is
//     pressable again; until the person's own next press or key).
// The page loads this module only when such a dialog is on the page (app.mjs renderDrawer): the walletless demo, whose
// village sheet has no research, never asks for it — its first load is unchanged. Pure but for the DOM it is given.

const CONTROL = 'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
const DIALOG = '.research-armed[aria-modal="true"]';

let doc = null;
/** How long after a close a fallen focus is still put back on the row's button (a pledge's answer at ×1 takes seconds). */
const WATCH_MS = 120_000;
/** The opener of the dialog on the page: the row's button (its tech id and village) and the watch's end, or null. */
let opener = null;

const dialogIn = d => d?.querySelector?.(DIALOG) ?? null;
const controls = dlg => [...dlg.querySelectorAll(CONTROL)].filter(el => el.getClientRects().length > 0);
const cancelOf = dlg => dlg.querySelector('.actions [data-act="research-cancel"]') ?? dlg.querySelector('[data-act="research-cancel"]');

function onKey(e) {
  const dlg = dialogIn(doc);
  // (closed: the person's own key ends the watch for the opener — the focus is theirs to move)
  if (!dlg) { opener = null; return; }
  if (e.key === 'Escape') {
    // before the page's own Escape (it would put the drawer away): the dialog closes, nothing else
    e.preventDefault(); e.stopImmediatePropagation();
    cancelOf(dlg)?.click();
    return;
  }
  if (e.key !== 'Tab') return;
  const list = controls(dlg);
  if (!list.length) { e.preventDefault(); return; }
  const at = list.indexOf(doc.activeElement);
  if (at === -1 || (e.shiftKey && at === 0) || (!e.shiftKey && at === list.length - 1)) {
    e.preventDefault(); e.stopImmediatePropagation();
    list[e.shiftKey ? list.length - 1 : 0].focus();
  }
}

// closed: the person's own press anywhere ends the watch for the opener (never a focus pulled back after it)
function onPointer() { if (!dialogIn(doc)) opener = null; }

// a focus that leaves the dialog (a press on the page behind cannot: the backdrop takes it) is put back in it
function onFocusIn(e) {
  const dlg = dialogIn(doc);
  if (dlg && !dlg.contains(e.target)) (cancelOf(dlg) ?? controls(dlg)[0])?.focus();
}

/**
 * After a write of the drawer (`body` = #panel-body): a dialog that has just opened takes the focus; one that has just
 * closed gives it back to its opener; a dialog still open whose focused node was written anew gets it again.
 */
export function sync(body) {
  if (!body) return;
  const d = body.ownerDocument;
  if (doc !== d) {
    doc?.defaultView?.removeEventListener('keydown', onKey, true);
    doc?.removeEventListener('focusin', onFocusIn, true);
    doc?.removeEventListener('pointerdown', onPointer, true);
    doc = d;
    // (on the window, in the capture phase: ahead of the page's document listeners — app.mjs delegate's Escape)
    doc.defaultView?.addEventListener('keydown', onKey, true);
    doc.addEventListener('focusin', onFocusIn, true);
    doc.addEventListener('pointerdown', onPointer, true);
  }
  const dlg = dialogIn(body);
  if (dlg) {
    const send = dlg.querySelector('[data-act="research-pledge"]');
    opener = { tech: send?.dataset.tech ?? '', village: send?.dataset.village ?? '', until: Date.now() + WATCH_MS };
    if (!dlg.contains(doc.activeElement)) cancelOf(dlg)?.focus();
    return;
  }
  if (!opener) return;
  // (after 「署名して差し出す」 the row's button is held while the order is on its way — a write that holds it, or writes it
  //  anew, drops the focus to <body> again, more than once —: for a while after the close the focus that FELL is put
  //  back on the row's button whenever it can take it; a focus the person put anywhere else ends the watch)
  if (Date.now() > opener.until) { opener = null; return; }
  const back = [...body.querySelectorAll('[data-act="research-arm"]')].find(b => b.dataset.tech === opener.tech && b.dataset.village === opener.village);
  const a = doc.activeElement;
  if (back && a === back) return;
  //  (a part of the drawer the page's keyboard rule rested it on — hud/kbfocus.mjs, no control — counts as fallen too)
  const fell = !a || a === doc.body || a === body || (body.contains(a) && a.matches?.(CONTROL) === false);
  if (!fell || !back) { opener = null; return; }
  if (!back.disabled) back.focus({ preventScroll: true });
}

/** Whether a confirm dialog is open (tests). */
export const isOpen = () => !!dialogIn(doc);
