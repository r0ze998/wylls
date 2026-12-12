// The WAR's GUESS PINS and RESULT SCREEN on the page (solo MVP PR 5, owner r0ze 2026-12-12 18:03 JST,
// wylls-solo-mvp-handoff.md §0-4 and §3 "PR 5"). A CHUNK OF ITS OWN, fetched only with ?war=1 (page-app.mjs): the classic
// page's first load and its result screen are untouched.
//
// The pins (guesspin.mjs): a chip beside each rival nation's token — the war strip's flag (wrapping __wyllsPact.stripRow,
// warpact-hud.mjs), the pact card's header, the Relations card's nation rows and the selection sheet's Diplomacy button
// (the last three added to the DOM where they stand) — one click: the next option; a right-click, a long press or the menu
// key: the list. Kept in the save's `guess` section (save.mjs sections: a page note, never a world input), locked at turn 65.
//
// The result screen (warresult.mjs): goalhud.mjs builds #demo-result as for every game (its role="dialog", resultKeys's
// focus ring, resultFirstFocus, "Keep looking", the data-demo-reset="now" button boot.mjs answers) and hands it here
// (`__wyllsWarResult.take(box)`) before it takes the focus; this file lays the war's four parts into it: (1) the persona
// reveal (~8 s), (2) goalhud's own path + ranking, (3) the betrayal timeline (~8 s), (4) the territory timelapse (~10 s,
// the world's frames, no fog) — ≤ ~30 s in all, "Skip" ends every animation at once, reduced motion (fx/motion.mjs: the
// player's setting and prefers-reduced-motion) shows each part at its end. The buttons: "Same war again" (the same seed —
// the page's own URL), "New war" (a new ?war-seed, PR 4's switch; PR 6 renames it), "Keep looking". The result card
// (PR 6) is not shown until it exists. Nothing here asks a server.
import { GUESS_SCHEMES, createGuess, fromSection, cyclePin, setPin, lockGuess, shouldLock, pinChipHtml, pinMenuHtml, PIN_TEXT } from './guesspin.mjs';
import { RESULT_TEXT, revealModel, timelineModel, eventText, landAt, countsOf, endTurn, lapseView, hexXY, revealHtml, timelineHtml, lapseHtml } from './warresult.mjs';
// (the page's own — goalhud.mjs resultFirstFocus, fx/motion.mjs motion, fgeo.mjs tileHex / locate / ringOf — come in `deps`:
//  importing them here would make the bundler split the first load's shared chunks anew, +6.6 KB measured)

const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
/** The reveal's pace (one card every REVEAL_STEP ms after the player's own), the timeline's and the timelapse's run. */
export const PACE = Object.freeze({ revealStep: 1_300, timeline: 8_000, lapse: 10_000 });
/** A press held this long opens the pin's list (a touch screen's "right-click"). */
export const LONG_PRESS_MS = 500;

const CSS = `
.gp-pin{display:inline-flex;align-items:center;gap:1px;min-width:26px;min-height:22px;padding:0 4px;margin-left:2px;border-radius:11px;border:1.5px dashed #6d6555;background:#fffaf0;color:#2a2214;font:700 11px/1 var(--ui,system-ui);cursor:pointer;touch-action:manipulation;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none;vertical-align:middle}
.gp-pin:not([data-gp-opt="?"]){border-style:solid;border-color:#8a6a1c;background:#f6e7b8}
.gp-pin[data-gp-locked="1"]{cursor:default;opacity:.85}
.gp-pin i{font-style:normal;font-size:9px}
.gp-pin:focus-visible{outline:3px solid #c9a24a;outline-offset:1px}
#demo-goal .wp-row .gp-pair{display:inline-flex;align-items:center;gap:3px;white-space:nowrap}
#demo-goal .wp-row .gp-pin{margin-left:0;margin-right:3px}
#war-pact-card header .gp-pin{margin-left:4px}
#gp-menu{position:fixed;z-index:230;background:#f6efdc;color:#2a2214;border:2px solid #c9a24a;border-radius:10px;padding:6px;box-shadow:0 8px 24px rgba(0,0,0,.45);display:flex;flex-direction:column;gap:3px;min-width:180px;font:var(--t2,14px)/1.3 var(--ui,system-ui)}
#gp-menu .gp-mh{margin:0 4px 3px;font-weight:700}
#gp-menu button{text-align:left;font:inherit;border-radius:7px;padding:6px 9px;min-height:32px;border:1px solid #2a2214;background:#fff;color:#2a2214;cursor:pointer}
#gp-menu button[aria-checked="true"]{background:#1f4d44;color:#fff;border-color:#1f4d44;font-weight:700}
#demo-result.dr-war .dr-card{max-width:min(980px,96vw);width:min(980px,96vw);text-align:left;padding:18px 20px}
#demo-result.dr-war .dr-card>svg:first-child{display:block;margin:0 auto}
#demo-result.dr-war h2{text-align:center}
#demo-result.dr-war .dw-grid{display:grid;grid-template-columns:1fr;gap:10px 18px}
@media (min-width:900px){#demo-result.dr-war .dw-grid{grid-template-columns:1fr 1fr}}
#demo-result.dr-war .dw-col>p{margin:4px 0}
#demo-result .dw-part{margin:6px 0 8px;padding:8px 0 0;border-top:1px solid rgba(29,42,38,.2);position:relative}
#demo-result .dw-part h3{margin:0 0 4px;font-size:var(--t2);color:#1f4d44}
#demo-result .dw-honest{margin:0 0 6px;font-size:13px;opacity:.85}
#demo-result .dw-skip{position:absolute;right:0;top:6px;padding:4px 10px;min-height:28px;font-size:12px}
#demo-result .dw-cards{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(3,1fr);gap:6px}
@media (max-width:520px){#demo-result .dw-cards{grid-template-columns:repeat(2,1fr)}}
#demo-result .dw-card{position:relative;min-height:118px;perspective:600px}
#demo-result .dw-face{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;padding:5px;border-radius:9px;border:1.5px solid #2a2214;background:#fff;text-align:center;backface-visibility:hidden;-webkit-backface-visibility:hidden;transition:transform .55s ease}
#demo-result .dw-face b{font-size:13px;line-height:1.2}
#demo-result .dw-face small{font-size:11.5px;line-height:1.25}
#demo-result .dw-flag{width:20px;height:20px;display:block}
#demo-result .dw-flag svg{width:20px;height:20px;display:block}
#demo-result .dw-front{background:#e4ddcb}
#demo-result .dw-back{transform:rotateY(180deg)}
#demo-result .dw-card.dw-on .dw-front{transform:rotateY(-180deg)}
#demo-result .dw-card.dw-on .dw-back,#demo-result .dw-you .dw-back{transform:none}
#demo-result .dw-you .dw-back{background:#f6efdc;border-style:dashed}
#demo-result .dw-card[data-dw-ally="1"] .dw-back{border:2.5px double #8a6a1c}
#demo-result .dw-ally{font-weight:700;color:#8a6a1c}
#demo-result .dw-pin i{display:inline-flex;align-items:center;justify-content:center;width:15px;height:15px;font-style:normal;font-weight:900;font-size:11px;color:#fff;vertical-align:-2px}
#demo-result .dw-ok{background:#1f6b3a;border-radius:50%}
#demo-result .dw-no{background:#9b1f2a;border-radius:2px}
#demo-result .dw-none{background:#8a8577;border-radius:2px;transform:rotate(45deg);width:11px!important;height:11px!important}
#demo-result .dw-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
#demo-result .dw-missing{margin:6px 0 0;font-size:13px}
#demo-result .dw-score{margin:6px 0 0;font-weight:700;font-size:15px;color:#1f4d44}
#demo-result .dw-reveal:not(.dw-done) .dw-missing,#demo-result .dw-reveal:not(.dw-done) .dw-score{visibility:hidden}
#demo-result .dw-line{position:relative;height:136px;margin:4px 6px 2px}
#demo-result .dw-axis{position:absolute;left:0;right:0;bottom:14px;height:2px;background:#1d2a26}
#demo-result .dw-cursor{position:absolute;bottom:10px;width:2px;height:122px;background:#c9a24a;left:var(--at,0%);transition:none}
#demo-result .dw-t0,#demo-result .dw-t1{position:absolute;bottom:0;font-size:10px;opacity:.7}
#demo-result .dw-t0{left:0}#demo-result .dw-t1{right:0}
#demo-result .dw-ev{position:absolute;bottom:calc(18px + var(--lane) * 18px);transform:translateX(-50%);width:16px;height:16px;display:flex;align-items:center;justify-content:center;font-size:11px;font-weight:800;line-height:1;border-radius:50%;background:#fff;border:1.5px solid var(--c);color:#1d2a26;opacity:.15;transition:opacity .2s}
#demo-result .dw-ev.dw-mine{border-width:2.5px;font-size:12px}
#demo-result .dw-ev.dw-k-betray{background:#9b1f2a;color:#fff;border-radius:2px}
#demo-result .dw-ev.dw-k-check,#demo-result .dw-ev.dw-k-near{border-radius:2px}
#demo-result .dw-ev.dw-k-check{border-width:2.5px;border-style:double}
#demo-result .dw-ev.dw-k-result{background:#c9a24a;color:#fff}
#demo-result .dw-line.dw-all .dw-ev,#demo-result .dw-ev.dw-seen{opacity:1}
#demo-result .dw-caption{min-height:1.4em;margin:2px 0 4px;font-size:13px;font-weight:700}
#demo-result .dw-list{margin:4px 0 0;padding:0 0 0 2px;list-style:none;max-height:180px;overflow:auto;font-size:12.5px}
#demo-result .dw-list li{padding:1px 0}
#demo-result .dw-list li.dw-mine{font-weight:700}
#demo-result .dw-lt{display:inline-block;min-width:2.2em;opacity:.7;font-variant-numeric:tabular-nums}
#demo-result .dw-more,#demo-result .dw-replay{padding:4px 10px;font-size:12px;min-height:30px}
#demo-result .dw-canvas{display:block;width:100%;height:auto;max-height:300px;background:#efe6cf;border-radius:8px;border:1px solid rgba(29,42,38,.3)}
#demo-result .dw-turn{font-weight:400;opacity:.8;margin-left:6px;font-variant-numeric:tabular-nums}
#demo-result .dw-legend{list-style:none;margin:4px 0;padding:0;display:flex;flex-wrap:wrap;gap:4px 10px;font-size:12px}
#demo-result .dw-legend li{display:flex;align-items:center;gap:4px}
#demo-result .dw-legend i{width:12px;height:12px;border-radius:2px;border:1px solid rgba(0,0,0,.4);display:inline-block}
@media (prefers-reduced-motion:reduce){#demo-result .dw-face,#demo-result .dw-ev{transition:none}}
#demo-result.dw-still .dw-face,#demo-result.dw-still .dw-ev{transition:none}
`;

/** A random seed for "New war" (1–9999, the page's own choice — never the world's: the world reads only its seed). */
export function newSeed(rand = globalThis.crypto?.getRandomValues ? () => globalThis.crypto.getRandomValues(new Uint32Array(1))[0] : null, now = 0) {
  const x = rand ? rand() : now;
  return (x % 9999) + 1;
}

/**
 * Start the pins and the war result screen (once): `deps` = `{lang, factionName, fill, flag, invalidate, resultFirstFocus,
 * motion, geo: {tileHex, locate, ringOf}}`, the page's own.
 * Sets `__wyllsWarResult` (`take(box)`: goalhud.mjs hands the result screen over; `guess()`: the pins now, for tests).
 */
export function startWarResult(doc = globalThis.document, deps = {}) {
  if (!doc || doc.getElementById('war-result-style')) return null;
  const win = doc.defaultView ?? globalThis;
  const L = () => (deps.lang?.() === 'en' ? 'en' : 'ja');
  const name = n => deps.factionName?.(n) ?? String(n);
  const flag = n => deps.flag?.(n) ?? '';
  const style = doc.createElement('style');
  style.id = 'war-result-style'; style.textContent = CSS;
  doc.head.appendChild(style);
  const demo = () => globalThis.__wyllsDemo;
  // (?guess=identity — a check of Phase 1's scheme only: the same UI with ? / HUMAN / AI; nothing in this world can tell)
  const SCHEME = new URLSearchParams(win.location?.search ?? '').get('guess') === 'identity' ? 'identity' : 'persona';
  let guess = fromSection(demo()?.section?.get('guess'), SCHEME);
  if (guess.scheme !== SCHEME) guess = createGuess(SCHEME);
  let live = null, g = null;
  const save = () => { try { demo()?.section?.set('guess', guess); } catch { /* no save: the pins live until the page goes */ } };
  const change = next => { if (next === guess) return false; guess = next; save(); refresh(); deps.invalidate?.(); decorate(); return true; };
  /** Every chip on the page shows the state now, in place (the same node keeps the focus; the strip's own redraw comes later). */
  function refresh() {
    const tpl = doc.createElement('template');
    for (const el of doc.querySelectorAll('.gp-pin[data-gp-nation]')) {
      tpl.innerHTML = chip(Number(el.dataset.gpNation), el.dataset.gpWhere ?? '');
      const fresh = tpl.content.firstElementChild;
      if (!fresh || fresh.outerHTML === el.outerHTML) continue;
      for (const a of ['data-gp-opt', 'data-gp-locked', 'aria-label', 'title']) { const v = fresh.getAttribute(a); if (v === null) el.removeAttribute(a); else el.setAttribute(a, v); }
      el.innerHTML = fresh.innerHTML;
    }
  }
  const bell = () => (Number.isInteger(g?.turn) ? g.turn : null);
  const chip = (n, where) => pinChipHtml(guess, n, { name: name(n), l: L(), where });
  const pinsOn = () => !!g?.war && g.posted !== null && g.posted !== undefined && Number.isInteger(g.player);

  // ------------------------------------------------------------------ the pins on the tokens
  // (the strip: __wyllsPact.stripRow wrapped — a chip after each rival flag; warpact-hud.mjs is not edited: PR 4 changes it)
  function wrapStrip() {
    const P = globalThis.__wyllsPact;
    if (!P?.stripRow || P.stripRow.gpWrapped) return;
    const orig = P.stripRow;
    const wrapped = () => {
      const html = orig();
      if (!html || !pinsOn() || g?.result) return html;
      // (verify-solo-war-p5: a flag and its pin wrap to the next line TOGETHER — a pin alone at a line's start read as the next flag's)
      return html.replace(/(<button type="button" class="wp-flag" data-pact-nation="(\d)"[\s\S]*?<\/button>)/g, (m, b, n) => `<span class="gp-pair">${b}${chip(Number(n), 'strip')}</span>`);
    };
    wrapped.gpWrapped = true;
    P.stripRow = wrapped;
    deps.invalidate?.();
  }
  /** The chips the DOM needs where the page draws tokens of its own (the pact card, the Relations rows, the selection sheet). */
  function decorate() {
    if (!pinsOn()) return;
    const put = (host, n, where, at = 'beforeend') => {
      const old = host.querySelector(`:scope > .gp-pin[data-gp-nation="${n}"]`), html = chip(n, where);
      if (old && old.outerHTML === html) return;
      if (old) old.outerHTML = html; else host.insertAdjacentHTML(at, html);
    };
    const card = doc.getElementById('war-pact-card'), hd = card && !card.hidden ? card.querySelector('header') : null;
    const open = hd ? Number(card.querySelector('[data-wp-nation]')?.dataset.wpNation) : NaN;
    if (hd && Number.isInteger(open) && open !== g.player) put(hd, open, 'card');
    for (const r of doc.querySelectorAll('#demo-rel-panel .rel-row[data-nation]')) { const n = Number(r.dataset.nation); if (Number.isInteger(n) && n !== g.player) put(r, n, 'relations'); }
    for (const b of doc.querySelectorAll('[data-act="war-pact"][data-nation]:not([data-op])')) {
      const n = Number(b.dataset.nation), host = b.parentElement;
      if (host && Number.isInteger(n) && n !== g.player) put(host, n, 'sheet');
    }
  }
  let queued = false;
  const soon = () => { if (queued) return; queued = true; (win.requestAnimationFrame ?? (f => setTimeout(f, 16)))(() => { queued = false; decorate(); }); };
  try { new win.MutationObserver(soon).observe(doc.body, { childList: true, subtree: true }); } catch { /* no observer: the poll decorates */ }

  // the list (right-click / long press / menu key)
  let menu = null, menuFor = null;
  function closeMenu(back = true) {
    if (!menu) return;
    menu.remove(); menu = null;
    if (back) doc.querySelector(`.gp-pin[data-gp-nation="${menuFor}"]`)?.focus?.();
    menuFor = null;
  }
  function openMenu(el) {
    const n = Number(el.dataset.gpNation);
    closeMenu(false);
    if (guess.lockedAt !== null) return;
    menu = doc.createElement('div');
    menu.id = 'gp-menu'; menu.setAttribute('role', 'menu'); menu.setAttribute('aria-label', PIN_TEXT[L()].menu(name(n)));
    menu.innerHTML = pinMenuHtml(guess, n, { name: name(n), l: L() });
    doc.body.appendChild(menu);
    menuFor = n;
    const r = el.getBoundingClientRect(), mw = menu.offsetWidth || 200, mh = menu.offsetHeight || 260;
    menu.style.left = `${Math.max(4, Math.min(win.innerWidth - mw - 4, r.left))}px`;
    menu.style.top = `${r.bottom + mh + 6 < win.innerHeight ? r.bottom + 4 : Math.max(4, r.top - mh - 4)}px`;
    (menu.querySelector('[aria-checked="true"]') ?? menu.querySelector('button'))?.focus?.();
  }
  let pressTimer = null, pressed = null, longDone = false;
  const own = e => e.target?.closest?.('.gp-pin,#gp-menu [data-gp-pick]');
  // (window capture: before warpact-hud's document capture, which takes every press in a Relations row and on a flag)
  win.addEventListener('click', e => {
    if (menu && !e.target?.closest?.('#gp-menu') && !e.target?.closest?.('.gp-pin')) closeMenu(false);
    const el = own(e);
    if (!el) return;
    e.preventDefault(); e.stopPropagation();
    if (el.dataset.gpPick !== undefined) { change(setPin(guess, Number(el.dataset.gpNation), el.dataset.gpPick, bell())); closeMenu(); return; }
    if (longDone) { longDone = false; return; }
    if (guess.lockedAt !== null) return;
    change(cyclePin(guess, Number(el.dataset.gpNation), bell()));
  }, true);
  win.addEventListener('contextmenu', e => { const el = e.target?.closest?.('.gp-pin'); if (!el) return; e.preventDefault(); e.stopPropagation(); if (!longDone) openMenu(el); }, true);
  win.addEventListener('pointerdown', e => {
    const el = e.target?.closest?.('.gp-pin');
    if (!el || e.button > 0) return;
    longDone = false; pressed = el;
    clearTimeout(pressTimer);
    pressTimer = setTimeout(() => { if (pressed === el) { longDone = true; openMenu(el); } }, LONG_PRESS_MS);
  }, true);
  const unpress = () => { clearTimeout(pressTimer); pressed = null; };
  win.addEventListener('pointerup', unpress, true);
  win.addEventListener('pointercancel', unpress, true);
  win.addEventListener('keydown', e => {
    if (menu && e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeMenu(); return; }
    if (menu && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
      const all = [...menu.querySelectorAll('button')], i = all.indexOf(doc.activeElement);
      e.preventDefault(); all[(i + (e.key === 'ArrowDown' ? 1 : all.length - 1)) % all.length]?.focus(); return;
    }
    const el = e.target?.closest?.('.gp-pin');
    if (el && (e.key === 'ContextMenu' || (e.key === 'F10' && e.shiftKey))) { e.preventDefault(); openMenu(el); }
  }, true);

  // ------------------------------------------------------------------ the result screen
  const fullMotion = () => { try { return deps.motion() === 'full'; } catch { return !win.matchMedia?.('(prefers-reduced-motion: reduce)').matches; } };
  let runs = [];
  const stopRuns = () => { for (const r of runs) r.stop(); runs = []; };
  /** The world's facts for the screen (null while the world is not read yet or has no result). */
  function facts() {
    if (!live || !g?.result || !g.war) return null;
    const personas = [0, 1, 2, 3, 4, 5].map(n => { try { return live.persona?.(n) ?? null; } catch { return null; } });
    let frames = null, log = [];
    try { frames = live.war?.frames?.() ?? null; } catch { frames = null; }
    try { log = live.pactLog?.() ?? []; } catch { log = []; }
    return { personas, frames, log };
  }
  function take(box) {
    if (!box || box.dataset.dwTaken) return false;
    try { if (live) g = live.goal(); } catch { /* the record of the last poll */ }
    if (!live || !g?.result) { box.dataset.dwWait = '1'; return false; }   // (filled when the world is read: poll)
    const f = facts();
    if (!f) return false;
    box.dataset.dwTaken = '1'; delete box.dataset.dwWait;
    // (a match decided before turn 65 locks the pins at its end; the lock is saved with them)
    if (guess.lockedAt === null) change(lockGuess(guess, g.result.bell));
    const l = L(), t = RESULT_TEXT[l], me = g.player, matchBells = g.war?.rules?.matchBells ?? 75;
    const rm = revealModel({ me, personas: f.personas, guess, log: f.log });
    const events = timelineModel({ me, log: f.log, frames: f.frames, castles: g.castles, result: g.result, posted: g.posted });
    box.classList.add('dr-war');
    box.dataset.dwScore = `${rm.score.correct}/${rm.score.of}`;
    const card = box.querySelector('.dr-card'), h2 = card?.querySelector('#demo-result-title'), note = card?.querySelector('.dr-note'), acts = card?.querySelector('.dr-acts');
    if (!card || !h2) return false;
    // (2) goalhud's own lines — the path, the text, the time, the standings — move into the grid's first column, under (1)
    const part2 = [];
    for (let el = h2.nextElementSibling; el && el !== note && el !== acts; el = el.nextElementSibling) part2.push(el);
    const grid = doc.createElement('div');
    grid.className = 'dw-grid';
    grid.innerHTML = `<div class="dw-col dw-a">${revealHtml(rm, l, { name, flag })}<div class="dw-part dw-standing" data-dw-part="standing"></div></div><div class="dw-col dw-b">${timelineHtml(events, l, { name, matchBells, fill: deps.fill ?? [] })}${lapseHtml(l, { matchBells })}</div>`;
    const stand = grid.querySelector('.dw-standing');
    for (const el of part2) stand.appendChild(el);
    h2.after(grid);
    grid.querySelector('.dw-reveal')?.insertAdjacentHTML('afterbegin', `<button type="button" class="dw-skip" data-dw="skip">${esc(t.skip)}</button>`);
    // the buttons: "Same war again" (goalhud's data-demo-reset="now" — the same URL, the same seed), "New war", "Keep looking"
    const again = acts?.querySelector('[data-demo-reset="now"]');
    if (again) { again.textContent = t.sameWar; again.dataset.warSame = '1'; again.insertAdjacentHTML('afterend', `<button type="button" data-demo-reset="now" data-war-new="1">${esc(t.newWar)}</button>`); }
    // the parts' animations, one after the other
    const still = !fullMotion();
    box.classList.toggle('dw-still', still);
    const reveal = revealRun(grid.querySelector('.dw-reveal'), still);
    const line = timelineRun(grid.querySelector('.dw-timeline'), events, { l, name, still });
    const lapse = lapseRun(grid.querySelector('.dw-lapse'), f.frames, { castles: g.castles, l, matchBells, still });
    runs = [reveal, line, lapse];
    reveal.start(() => line.start(() => lapse.start()));
    return true;
  }
  /** (1) the cards turn one by one (the player's own at once), then the missing persona and the score. */
  function revealRun(sec, still) {
    const cards = [...(sec?.querySelectorAll('.dw-card:not(.dw-you)') ?? [])];
    let timers = [], done = false, next = null;
    const finish = () => { if (done) return; done = true; for (const x of timers) clearTimeout(x); for (const c of cards) c.classList.add('dw-on'); sec?.classList.add('dw-done'); sec?.querySelector('.dw-skip')?.remove(); const n = next; next = null; n?.(); };
    return {
      start(then) {
        next = then;
        if (still) return finish();
        cards.forEach((c, i) => timers.push(setTimeout(() => c.classList.add('dw-on'), (i + 1) * PACE.revealStep)));
        timers.push(setTimeout(finish, (cards.length + 1) * PACE.revealStep));
      },
      stop: finish,
    };
  }
  /** (3) the cursor sweeps the match's turns; each mark lights as it passes, the caption says the newest. */
  function timelineRun(sec, events, { l, name, still }) {
    const line = sec?.querySelector('.dw-line'), cap = sec?.querySelector('.dw-caption'), marks = [...(line?.querySelectorAll('.dw-ev') ?? [])];
    let raf = null, done = false, next = null;
    const show = frac => {
      line?.style.setProperty('--at', `${(frac * 100).toFixed(2)}%`);
      line?.querySelector('.dw-cursor')?.style.setProperty('left', `${(frac * 100).toFixed(2)}%`);
      let last = null;
      for (const m of marks) { const on = parseFloat(m.style.left) <= frac * 100 + 0.01; m.classList.toggle('dw-seen', on); if (on) last = m; }
      if (cap && last) { const e = events[Number(last.style.getPropertyValue('--i'))]; if (e) cap.textContent = `${e.T}: ${eventText(e, l, name)}`; }
    };
    const finish = () => { if (done) return; done = true; if (raf) (win.cancelAnimationFrame ?? clearTimeout)(raf); line?.classList.add('dw-all'); show(1); if (cap && events.length) cap.textContent = `${events[events.length - 1].T}: ${eventText(events[events.length - 1], l, name)}`; const n = next; next = null; n?.(); };
    return {
      start(then) {
        next = then;
        if (still || !line) return finish();
        whenSeen(sec, () => {
          const t0 = performance.now(), tick = () => { if (done) return; const k = Math.min(1, (performance.now() - t0) / PACE.timeline); show(k); if (k >= 1) finish(); else raf = (win.requestAnimationFrame ?? (f => setTimeout(f, 16)))(tick); };
          tick();
        });
      },
      stop: finish,
    };
  }
  /** (4) the land turn by turn on a canvas (every nation's colour; the castles ringed; no fog), then its last turn. */
  function lapseRun(sec, fr, { castles, l, matchBells, still }) {
    const cv = sec?.querySelector('.dw-canvas'), turnEl = sec?.querySelector('.dw-turn'), legend = sec?.querySelector('.dw-legend'), t = RESULT_TEXT[l];
    const end = endTurn(fr), fill = deps.fill ?? [];
    let raf = null, done = false, view = null;
    const ctx = cv?.getContext?.('2d');
    const draw = T => {
      if (!ctx) return;
      const w = cv.width, h = cv.height;
      view ??= lapseView(fr, castles, w, h, deps.geo);
      const land = landAt(fr, T), s = view.size;
      ctx.clearRect(0, 0, w, h);
      const hex = (x, y, r) => { ctx.beginPath(); for (let k = 0; k < 6; k++) { const a = Math.PI / 180 * (60 * k - 30); ctx[k ? 'lineTo' : 'moveTo'](x + r * Math.cos(a), y + r * Math.sin(a)); } ctx.closePath(); };
      for (const x of view.tiles) {
        const px = view.ox + x.x * s, py = view.oy + x.y * s, o = land.get(x.key);
        hex(px, py, s * 0.98);
        ctx.fillStyle = o === undefined ? '#e3d8bb' : fill[o] ?? '#888';
        ctx.fill();
        if (o !== undefined) { ctx.lineWidth = Math.max(0.6, s * 0.18); ctx.strokeStyle = 'rgba(29,42,38,.55)'; ctx.stroke(); }
      }
      for (const c of castles ?? []) {
        const hx = deps.geo.tileHex(c.p, c.q, c.tile); if (!hx) continue;
        const p = hexXY(hx.q, hx.r, s), o = land.get(`${c.p},${c.q},${c.tile}`);
        ctx.beginPath(); ctx.arc(view.ox + p.x, view.oy + p.y, Math.max(3, s * 1.1), 0, Math.PI * 2);
        ctx.lineWidth = 2; ctx.strokeStyle = '#1d2a26'; ctx.stroke();
        ctx.beginPath(); ctx.arc(view.ox + p.x, view.oy + p.y, Math.max(1.5, s * 0.55), 0, Math.PI * 2);
        ctx.fillStyle = o === undefined ? '#fff' : fill[o] ?? '#888'; ctx.fill();
      }
      if (turnEl) { turnEl.textContent = t.turn(T, matchBells); turnEl.dataset.dwTurn = String(T); }
      if (legend) {
        const c = countsOf(land);
        legend.innerHTML = c.map((k, n) => `<li data-dw-tiles="${n}:${k}"><i style="background:${fill[n] ?? '#888'}"></i>${esc(name(n))} ${esc(t.tiles(k))}</li>`).join('');
      }
    };
    const finish = () => { if (done) return; done = true; if (raf) (win.cancelAnimationFrame ?? clearTimeout)(raf); draw(end); sec?.classList.add('dw-done'); };
    const play = () => {
      done = false;
      const t0 = performance.now(), tick = () => { if (done) return; const k = Math.min(1, (performance.now() - t0) / PACE.lapse); draw(Math.round(k * end)); if (k >= 1) finish(); else raf = (win.requestAnimationFrame ?? (f => setTimeout(f, 16)))(tick); };
      tick();
    };
    draw(0);
    sec?.querySelector('[data-dw="replay"]')?.addEventListener('click', e => { e.preventDefault(); if (!done) return; play(); });
    return {
      // (verify-solo-war-p5: "Skip" before this part came into view ended it — `done` — and the observer's late call must not play it again)
      start() { if (still || !fr) return finish(); whenSeen(sec, () => { if (!done) play(); }); },
      stop: finish,
    };
  }
  /** Run `fn` once `el` is at least partly in the card's view (a phone scrolls to the later parts; no observer: at once). */
  function whenSeen(el, fn) {
    if (!el || !win.IntersectionObserver) return fn();
    const io = new win.IntersectionObserver(es => { if (es.some(x => x.isIntersecting)) { io.disconnect(); fn(); } }, { threshold: 0.25 });
    io.observe(el);
  }
  // the screen's own buttons (skip, events, and New war: a new ?war-seed before boot.mjs starts over)
  win.addEventListener('click', e => {
    const b = e.target?.closest?.('#demo-result [data-dw], #demo-result [data-war-new]');
    if (!b) return;
    if (b.dataset.warNew) {
      try { const u = new URL(win.location.href); u.searchParams.set('war-seed', String(newSeed())); win.history.replaceState(win.history.state, '', u); } catch { /* the same war, then */ }
      return;   // (boot.mjs's own click handler starts over — the page loads the new address)
    }
    if (b.dataset.dw === 'skip') { e.preventDefault(); for (const r of [...runs]) r.stop(); b.remove(); doc.querySelector('#demo-result [data-dr="look"]')?.focus?.({ preventScroll: true }); }
    if (b.dataset.dw === 'events') {
      const list = b.nextElementSibling, open = list?.hidden === true;
      if (list) list.hidden = !open;
      b.setAttribute('aria-expanded', String(open));
      b.textContent = open ? RESULT_TEXT[L()].hide : RESULT_TEXT[L()].events(list?.children.length ?? 0);
    }
  }, true);

  // ------------------------------------------------------------------ the poll
  async function poll() {
    try {
      live = await demo()?.world?.();
      g = live?.goal ? live.goal() : null;
    } catch { return; }
    if (!g?.war) return;
    wrapStrip();
    if (pinsOn() && guess.lockedAt === null && shouldLock(g)) change(lockGuess(guess, g.turn));
    decorate();
    const box = doc.getElementById('demo-result');
    if (box && !box.dataset.dwTaken && g.result) {
      const had = box.contains(doc.activeElement);
      if (take(box) && had) deps.resultFirstFocus?.(box, box.querySelector('[data-dr="look"]'))?.focus?.({ preventScroll: true });
    }
    if (!box && runs.length) stopRuns();
  }
  const hooks = {
    take,
    guess: () => structuredClone(guess),
    schemes: GUESS_SCHEMES,
    poll,
  };
  globalThis.__wyllsWarResult = hooks;
  setInterval(poll, 1000);
  poll();
  return hooks;
}
