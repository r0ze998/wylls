// phone-play (owner r0ze 2026-12-11 02:02, Q-LP89-1 (a): "On phones: goal strip stays 1 row during play, notices show as
// 1-line toast auto-hiding after ~4s (kept in bell), sideways village bar = 1 row"). On a phone (759 px wide and narrower),
// from Join to the result, a notice of the map's stack comes as ONE line (src/phonelayout.mjs lineToasts); a tap on the
// line shows its whole card, which then stays until its × or its own life's end. The browser checks written for whole
// cards — a tall notice under the goal card, over a drawer, cut above the foot (fix-loop59, fix-lp59-upright, fix-vfl59,
// fix-vfl59v, fix-lp66 …) — call wholeCard() once their notice is up: it reads the line, taps it as a player does and
// hands back what it saw, so each check says the new rule (P0) and then checks its own rules on the whole card as before.
//
//   const P = await wholeCard(page, { touch });   →  { line: false }  no one-line notice is up (a desktop, a wide layout,
//                                                    before Join, after the result): nothing was pressed
//                                                 →  { line: true, rule, h, clipped, open, wholeH }
/** The first notice of the stack that is a line (not leaving), read in the page. */
function lineNow() {
  const n = document.querySelector('#feed > .toast[data-dpl-line]:not(.leaving)');
  if (!n) return null;
  const r = n.getBoundingClientRect(), words = n.matches('.turn-strip') ? n.querySelector('.turn-rows') : n.querySelector('.toast-text');
  const wr = words?.getBoundingClientRect();
  const x = wr ? wr.left + Math.min(40, wr.width / 2) : r.left + 60, y = r.top + r.height / 2, at = document.elementFromPoint(x, y);
  return { rule: n.getAttribute('data-dpl-line'), key: n.dataset.key, h: r.height, x, y, onTop: !!at && n.contains(at) && !at.closest('button, a'),
    clipped: !!words && words.scrollWidth > words.clientWidth + 1, acts: [...n.querySelectorAll('.toast-acts, .turn-acts')].some(e => e.getClientRects().length > 0) };
}
/** How high a one-line notice may be (px): its 44-px × and the card's own padding and border. */
export const LINE_MAX_H = 56;
export async function wholeCard(page, { touch = true, wait = 3000 } = {}) {
  let L = await page.evaluate(lineNow);
  if (!L) return { line: false };
  const first = L;
  const isOpen = k => { const n = [...document.querySelectorAll('#feed > .toast')].find(e => e.dataset.key === k && !e.classList.contains('leaving')); return !!n && !n.hasAttribute('data-dpl-line'); };
  let open = false;
  // a real tap on its words (never its ×), once the line has come to rest where it will stand (the goal card's placement
  // moves a new notice under the card a frame after it comes: the point is read again until the line is on top there)
  for (let i = 0; i < 4 && !open; i++) {
    for (let k = 0; k < 10 && L && !L.onTop; k++) { await page.waitForTimeout(100); L = await page.evaluate(lineNow); }
    if (!L) break;
    if (touch) await page.touchscreen.tap(L.x, L.y); else await page.mouse.click(L.x, L.y);
    open = await page.waitForFunction(isOpen, first.key, { timeout: wait / 2 }).then(() => true, () => false);
    if (!open) L = await page.evaluate(lineNow);
  }
  L = first;
  // (the mouse does not rest on the card: a pointer on a line stops its time, and a check that samples for seconds reads the card, not a hover)
  if (!touch) await page.mouse.move(2, 2);
  const wholeH = await page.evaluate(k => [...document.querySelectorAll('#feed > .toast')].find(e => e.dataset.key === k)?.getBoundingClientRect().height ?? 0, L.key);
  return { line: true, rule: L.rule, h: L.h, clipped: L.clipped, acts: L.acts, open, wholeH };
}
/** P0's sentence and verdict for a check's own `check(ok, what)`. */
export const lineSays = (P, tag) => [!P.line || (P.h <= LINE_MAX_H && !P.acts && P.open),
  P.line ? `[${tag}] P0 (Q-LP89-1 (a)) the notice came as ONE line (${Math.round(P.h)} px, rule "${P.rule}"${P.clipped ? ', its sentence ends in "…"' : ''}, no buttons but ×); a tap showed the whole card (${Math.round(P.wholeH)} px${P.open ? '' : ' — NOT opened'})`
    : `[${tag}] P0 no one-line notice here (not a phone during play): the card is whole as it comes`];
