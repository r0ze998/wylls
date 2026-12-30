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
//
// (solo-war-p6, PR 6) "Same war again" and "New war" put the seed in the address (?seed=N, warmode.mjs rematchUrl — the same
// seed, or a new one from crypto.getRandomValues) before boot.mjs starts over; "Result card" opens the card (sharecard.mjs:
// the text to copy, the 1200×630 picture to save or share, the challenge link); the result's number "War #N" (warhash.mjs,
// SHA-256 over the save's inputs, never sent) heads it. The measurement (track.mjs, handed in as deps.track: console only
// with ?debug=track, no request) is called from here: war_start, war_end, war_abandon, betrayal, win_threat, rematch, share
// — each once per match (the save's `track` section remembers what was counted, so a reload counts nothing twice).
import { GUESS_SCHEMES, createGuess, fromSection, cyclePin, setPin, lockGuess, shouldLock, pinChipHtml, pinMenuHtml, PIN_TEXT } from './guesspin.mjs';
import { RESULT_TEXT, revealModel, timelineModel, eventText, landAt, countsOf, endTurn, lapseView, hexXY, revealHtml, timelineHtml, lapseHtml, ratesHtml, skipHost, lapseMarks, markLook, EVENT_MARKS } from './warresult.mjs';
import { optionWord } from './guesspin.mjs';
import { newSeed as drawSeed, rematchUrl, warUrl } from './warmode.mjs';
import { warRecord, warHash, warNumber } from './warhash.mjs';
import { CARD_W, CARD_H, cardModel, cardText, drawCard, pactStats, rankOf, svgForImage, cardFileName, potCard, repCard, mineHtml, MINE_CSS } from './sharecard.mjs';
// (Pot PR 6: the player's alliance record at the end — kept / broke — the same tally the masks and the Mask-Off read)
import { tally } from '../../screens/demopact.mjs';
import { threatsOf, repHistory } from '../../screens/demopersona.mjs';
// (Pot PR 5: the masks — the strip / pact card's masked seats are warpact-hud.mjs's; the Mask-Off's fronts use the same drawing)
import { MASK_CSS } from './warmask.mjs';
// (Pot PR 4: the prize's flow in the prize row — potbox.mjs, pure; its runner and style potbox-hud.mjs)
import { flowModel, flowHtml } from './potbox.mjs';
import { flowRun, potCss } from './potbox-hud.mjs';
import { filmOn } from './pothud.mjs';
// (the page's own — goalhud.mjs resultFirstFocus, fx/motion.mjs motion, fgeo.mjs tileHex / locate / ringOf — come in `deps`:
//  importing them here would make the bundler split the first load's shared chunks anew, +6.6 KB measured)

const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
/** The reveal's pace (one card every REVEAL_STEP ms after the player's own), the timeline's and the timelapse's run. */
export const PACE = Object.freeze({ revealStep: 1_300, timeline: 8_000, lapse: 10_000 });
/** (verify-pr752) How long the result card takes no pointer press after "Skip" (ms): a double tap's second press lands on nothing. */
export const SKIP_HOLD_MS = 500;
/** A press held this long opens the pin's list (a touch screen's "right-click"). */
export const LONG_PRESS_MS = 500;

const CSS = `
.gp-pin{display:inline-flex;align-items:center;gap:1px;min-width:26px;min-height:22px;padding:0 4px;margin-left:2px;border-radius:11px;border:1.5px dashed #6d6555;background:#fffaf0;color:#2a2214;font:700 11px/1 var(--ui,system-ui);cursor:pointer;touch-action:manipulation;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none;vertical-align:middle}
.gp-pin:not([data-gp-opt="?"]){border-style:solid;border-color:#8a6a1c;background:#f6e7b8}
.gp-pin[data-gp-locked="1"]{cursor:default;opacity:.85}
.gp-pin i{font-style:normal;font-size:9px}
.gp-pin:focus-visible{outline:3px solid #c9a24a;outline-offset:1px}
#demo-goal .wp-row .gp-pair{position:relative;display:inline-flex}
#demo-goal .wp-row .gp-pin{position:absolute;z-index:1;left:21px;top:-5px;margin:0;min-width:24px;padding:0 3px}
#demo-goal .wp-row .gp-pin i{position:absolute;right:-4px;top:-6px}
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
#demo-result .dw-part.dw-skipping>h3{padding-right:84px}
#demo-result.dw-hold .dr-card *{pointer-events:none}
#demo-result .dw-scrub{display:block;width:100%;margin:6px 0 2px;min-height:28px;accent-color:#1f4d44}
#demo-result .dw-scrub[hidden]{display:none}
#demo-result .dw-cards{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(3,1fr);gap:6px}
@media (max-width:520px){#demo-result .dw-cards{grid-template-columns:repeat(2,1fr)}}
#demo-result .dw-card{position:relative;min-height:150px;perspective:600px}
#demo-result .dw-mask{line-height:0;margin:1px 0}
#demo-result .dw-mrep{font-weight:700}
#demo-result .dw-mpin{opacity:.8;font-style:italic}
#demo-result .dw-rep{font-weight:700;color:#1f4d44;font-variant-numeric:tabular-nums}
#demo-result .dw-rdet>summary{cursor:pointer;list-style:none}#demo-result .dw-rdet>summary::-webkit-details-marker{display:none}#demo-result .dw-rdet>summary::before{content:"▸ ";color:#1f4d44}#demo-result .dw-rdet[open]>summary::before{content:"▾ "}#demo-result .dw-rdet>summary h3{display:inline}#demo-result .dw-rdet[open]>summary{margin-bottom:4px}
#demo-result .dw-rlist{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:3px;font-size:12.5px}
#demo-result .dw-rlist li{display:grid;grid-template-columns:12px minmax(60px,1fr) 150px;grid-template-rows:auto auto;column-gap:6px;align-items:center}
#demo-result .dw-rlist li.dw-mine b{text-decoration:underline}
#demo-result .dw-rlist .dw-rto{grid-column:2 / 4;font-variant-numeric:tabular-nums;opacity:.9}
#demo-result .dw-dot{width:10px;height:10px;border-radius:2px;border:1px solid rgba(0,0,0,.4);display:inline-block}
#demo-result .dw-spark{display:block;width:150px;height:26px}
#demo-result .dw-reveal:not(.dw-done) ~ .dw-rates .dw-spark,#demo-result .dw-reveal:not(.dw-done) ~ .dw-rates .dw-rto{visibility:hidden}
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
#demo-result.dw-vm{opacity:0;pointer-events:none}
@media (prefers-reduced-motion:reduce){#demo-result .dw-face,#demo-result .dw-ev{transition:none}}
#demo-result.dw-still .dw-face,#demo-result.dw-still .dw-ev{transition:none}
`;

/** A random seed for "New war" (solo-war-p6: warmode.mjs newSeed — 1 … 999,999 from crypto.getRandomValues; the page's own
 *  choice, never the world's: the world reads only its seed). `rand`: a u32 source (tests hand their own). */
export function newSeed(rand = globalThis.crypto?.getRandomValues ? () => globalThis.crypto.getRandomValues(new Uint32Array(1))[0] : null, now = 0) {
  return drawSeed(rand ?? (() => now));
}

/** (solo-war-p6) The result card's buttons and lines. */
export const SHARE_TEXT = {
  en: { card: 'Result card', cardH: 'Result card', copy: 'Copy text', png: 'Save picture', share: 'Share…', link: 'Copy challenge link', copied: 'Copied.', linkCopied: 'Challenge link copied.', saved: 'Picture saved.', shared: 'Shared.', failed: 'Could not copy: select the text and copy it.', noPic: 'This browser cannot make the picture.', warNo: n => `War #${n}`, picAlt: n => `Result card of War #${n}` },
  ja: { card: '結果カード', cardH: '結果カード', copy: '文面をコピー', png: '画像を保存', share: '共有…', link: '挑戦リンクをコピー', copied: 'コピーしました。', linkCopied: '挑戦リンクをコピーしました。', saved: '画像を保存しました。', shared: '共有しました。', failed: 'コピーできませんでした。文面を選んでコピーしてください。', noPic: 'このブラウザでは画像を作れません。', warNo: n => `戦争 #${n}`, picAlt: n => `戦争 #${n} の結果カード` },
};
const SHARE_CSS = `
#demo-result .dw-warno{margin:-4px 0 6px;text-align:center;font-weight:700;letter-spacing:.02em;color:#1f4d44}
#demo-result .dw-share{margin:8px 0 4px;padding:8px 0 0;border-top:1px solid rgba(29,42,38,.2)}
#demo-result .dw-share h3{margin:0 0 4px;font-size:var(--t2);color:#1f4d44}
#demo-result .dw-text{margin:0 0 6px;padding:8px 10px;white-space:pre-wrap;overflow-wrap:anywhere;font:13px/1.45 ui-monospace,SFMono-Regular,Menlo,monospace;background:#fff;border:1px solid rgba(29,42,38,.35);border-radius:7px;user-select:text;-webkit-user-select:text}
#demo-result .dw-sbtn{display:flex;flex-wrap:wrap;gap:6px;margin:0 0 6px}
#demo-result .dw-sbtn button{min-height:34px;padding:5px 12px;font-size:13px}
#demo-result .dw-pic{display:block;width:100%;max-width:480px;height:auto;border:1px solid rgba(29,42,38,.35);border-radius:6px}
#demo-result .dw-status{min-height:1.3em;margin:2px 0;font-size:12.5px;font-weight:700}
`;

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
  style.id = 'war-result-style'; style.textContent = CSS + SHARE_CSS + MASK_CSS + MINE_CSS;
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

  // ------------------------------------------------------------------ (solo-war-p6) the measurement: once per match
  // (the save's `track` section: what this match has counted — a reload, a second tab of the same save count nothing twice;
  //  a new war is a new save, so a new section. Only the facts the table names; nothing leaves the page: track.mjs)
  const T = () => deps.track ?? globalThis.__wyllsTrack ?? null;
  const mode = () => demo()?.mode ?? {};
  let counted = (() => { const x = demo()?.section?.get('track'); return x && x.v === 1 && Array.isArray(x.keys) ? new Set(x.keys) : new Set(); })();
  /** Count `event` once under `key` (false when it was counted already). */
  function once(key, event, props) {
    if (counted.has(key)) return false;
    counted.add(key);
    try { demo()?.section?.set('track', { v: 1, keys: [...counted].slice(-400) }); } catch { /* counted for this page only */ }
    T()?.track(event, props);
    return true;
  }
  const turnOf = b => (Number.isInteger(b) && Number.isInteger(g?.posted) ? b - g.posted : null);
  /** war_start at T0, betrayal per betray entry, win_threat per nation × path × level (the record's own numbers, polled). */
  function measure() {
    if (!g?.war || !pinsOn()) return;
    if (!counted.has('start')) { const re = !!T()?.takeRematch?.(); once('start', 'war_start', { seed: mode().seed ?? null, nation: g.player, challenge: !!mode().challenge && !re, nth: T()?.startWar?.() ?? null }); }
    for (const x of g.pact?.log ?? []) if (x.kind === 'betray') once(`betray:${x.bell}:${x.a}:${x.b}:${x.pact ?? ''}`, 'betrayal', { turn: turnOf(x.bell), by_player: x.a === g.player, on_player: x.b === g.player });
    if (g.result) return;
    let th = null;
    try { th = threatsOf(g, g.turn); } catch { th = null; }
    if ((th ?? []).some(t => (t.paths ?? []).some(x => x.level === 'check'))) loadMoment();   // (victory-moments: ready before the win)
    else if (Number.isInteger(g.war?.left) && g.war.left <= 3) loadMoment();   // (judge-lines-d: …and before a time-up's ranking)
    for (const t of th ?? []) for (const x of t.paths ?? []) for (const lv of ['near', 'check']) {
      if (x.level === lv || (lv === 'near' && x.level === 'check')) once(`threat:${t.nation}:${x.path}:${lv}`, 'win_threat', { path: x.path, level: lv, turn: g.war?.T ?? null, is_player: t.nation === g.player });
    }
  }
  win.addEventListener('pagehide', () => { if (g?.war && pinsOn() && !g.result) T()?.track('war_abandon', { turn: g.war?.T ?? null }); });

  // ------------------------------------------------------------------ the pins on the tokens
  // (the strip: __wyllsPact.stripRow wrapped — a chip after each rival flag; warpact-hud.mjs is not edited: PR 4 changes it)
  function wrapStrip() {
    const P = globalThis.__wyllsPact;
    if (!P?.stripRow || P.stripRow.gpWrapped) return;
    const orig = P.stripRow;
    const wrapped = () => {
      const html = orig();
      if (!html || !pinsOn() || g?.result) return html;
      // (verify-solo-war-p5: a flag and its pin are ONE box; war-seat-row, Q-VPOTS-1 (a): the pin sits on the flag's upper right corner)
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
    const l = L(), t = RESULT_TEXT[l], me = Number.isInteger(globalThis.__wyllsOnlineSeat) ? globalThis.__wyllsOnlineSeat : g.player, matchBells = g.war?.rules?.matchBells ?? 75;
    // (Pot PR 5) every seat's alliance record through the war: the record's simulated past + this war's ended alliances
    const hist = g.pact?.rep ? repHistory(g.pact.rep, f.log, { posted: g.posted, end: g.result.bell }) : null;
    const rm = revealModel({ me, personas: f.personas, rulers: g.pact?.rulers ?? null, guess, log: f.log, hist });
    const events = timelineModel({ me, log: f.log, frames: f.frames, castles: g.castles, result: g.result, posted: g.posted, hist, pot: g.prize, announced: g.science?.announced ?? [] });
    box.classList.add('dr-war');
    box.dataset.dwScore = `${rm.score.correct}/${rm.score.of}`;
    const card = box.querySelector('.dr-card'), h2 = card?.querySelector('#demo-result-title'), note = card?.querySelector('.dr-note'), acts = card?.querySelector('.dr-acts');
    if (!card || !h2) return false;
    // (2) goalhud's own lines — the path, the text, the time, the standings — move into the grid's first column, under (1)
    const part2 = [];
    for (let el = h2.nextElementSibling; el && el !== note && el !== acts; el = el.nextElementSibling) part2.push(el);
    const grid = doc.createElement('div');
    grid.className = 'dw-grid';
    grid.innerHTML = `<div class="dw-col dw-a">${revealHtml(rm, l, { name, flag })}${ratesHtml(hist, l, { name, fill: deps.fill ?? [], me, matchBells })}<div class="dw-part dw-standing" data-dw-part="standing"></div></div><div class="dw-col dw-b">${timelineHtml(events, l, { name, matchBells, fill: deps.fill ?? [] })}${lapseHtml(l, { matchBells })}</div>`;
    const stand = grid.querySelector('.dw-standing');
    for (const el of part2) stand.appendChild(el);
    // (Pot PR 4) the pot row's flow: the pot → its winners → each share → its ally → the final amounts (from the record)
    const potRow = stand.querySelector('.dr-pot'), fm = flowModel(g.prize);
    if (potRow && fm) { potCss(doc); potRow.insertAdjacentHTML('afterend', flowHtml(fm, { l, name, me, film: filmOn(win.location?.search ?? ''), fill: deps.fill ?? [] })); }
    h2.after(grid);
    // (timelapse-full G1) "Skip" stands in the part that plays (warresult.mjs skipHost): the reveal, then the timeline, then
    // the timelapse — it was removed with the reveal's end, and the timeline + timelapse (~18 s) could not be skipped
    const partEl = { reveal: grid.querySelector('.dw-reveal'), timeline: grid.querySelector('.dw-timeline'), lapse: grid.querySelector('.dw-lapse') };
    const ended = { reveal: false, timeline: false, lapse: false };
    const placeSkip = () => {
      const at = skipHost(ended), sec = at ? partEl[at] : null;
      let b = grid.querySelector('.dw-skip');
      for (const el of Object.values(partEl)) el?.classList.toggle('dw-skipping', !!sec && el === sec);
      if (!sec) { if (b) { const had = doc.activeElement === b; b.remove(); if (had) doc.querySelector('#demo-result [data-dr="look"]')?.focus?.({ preventScroll: true }); } return; }
      if (b?.parentElement === sec) return;
      const had = !!b && doc.activeElement === b;
      if (!b) { sec.insertAdjacentHTML('afterbegin', `<button type="button" class="dw-skip" data-dw="skip">${esc(t.skip)}</button>`); b = sec.querySelector('.dw-skip'); }
      else sec.insertAdjacentElement('afterbegin', b);
      if (had) b.focus({ preventScroll: true });
    };
    const partEnded = (part, yes = true) => { ended[part] = yes; placeSkip(); };
    placeSkip();
    // the buttons: "Same war again" (goalhud's data-demo-reset="now" — the same URL, the same seed), "New war", "Keep looking"
    const again = acts?.querySelector('[data-demo-reset="now"]');
    if (again) { again.textContent = t.sameWar; again.dataset.warSame = '1'; again.insertAdjacentHTML('afterend', `<button type="button" data-demo-reset="now" data-war-new="1">${esc(t.newWar)}</button>`); }
    // the parts' animations, one after the other
    const still = !fullMotion();
    box.classList.toggle('dw-still', still);
    const reveal = revealRun(partEl.reveal, still, () => partEnded('reveal'));
    const line = timelineRun(partEl.timeline, events, { l, name, still, onEnd: () => partEnded('timeline') });
    const lapse = lapseRun(partEl.lapse, f.frames, { castles: g.castles, events, result: g.result, player: g.player, l, matchBells, still, onEnd: () => partEnded('lapse'), onPlay: () => partEnded('lapse', false) });
    const flow = flowRun(stand.querySelector('.pf'), { still });
    runs = [reveal, line, lapse, flow];
    // (victory-moments) the winning path's moment first (victorymoment.mjs, fetched now), then the parts as before
    moment(box, () => { reveal.start(() => line.start(() => lapse.start())); flow.start(); });
    // (Pot PR 6) "Your result": the prize row (what you received, shares passed / received), the record before → after
    // and the seat button — under the prize's flow (or the standings' head when there is no flow)
    const film = filmOn(win.location?.search ?? ''), mine = mineParts(f, hist, film, l);
    const mineAt = stand.querySelector('.pf') ?? potRow;
    if (mineAt) mineAt.insertAdjacentHTML('afterend', mineHtml(mine));
    else stand.insertAdjacentHTML('afterbegin', mineHtml(mine));
    // (solo-war-p6) the card, the number, war_end
    shareParts(box, { rm, events, f, l, matchBells, mine });
    return true;
  }
  // ------------------------------------------------------------------ (victory-moments) the path's moment before the screen
  // ~3 s over the page between the win and this screen (victorymoment.mjs: one look per path in the winner's colour and
  // crest, the path's name its only words). A lazy chunk of its own, fetched when a nation is first one step from a win
  // (check) or at the result. Once per result: the save's `vm` section keeps the result's key, so a reload at the result
  // shows the screen at once. Effects off: none; reduced motion: the end frame, held. A tap, a click or any key ends it
  // (the key does nothing else: the screen's focused button stays as it was) — not in the moment's first 0.3 s, nor while
  // its chunk is still coming (vm-veil-skip, Q-V751-2 a: swallowed, not a skip). Not fetched in time (1.5 s): no moment.
  let vmMod = null, vmEnd = null, vmSkip = null;
  const loadMoment = () => (vmMod ??= import('./victorymoment.mjs').catch(() => { vmMod = null; return null; }));
  const motionLevel = () => { try { return deps.motion?.() ?? 'full'; } catch { return 'full'; } };
  function moment(box, begin) {
    let started = false;
    const go = () => { if (started) return; started = true; vmEnd = vmSkip = null; box.classList.remove('dw-vm'); begin(); };
    const lvl = motionLevel(), seen = demo()?.section?.get('vm');
    // (the plan is pure and tiny: decided here, so a moment that would not play never fetches the chunk)
    // (judge-lines-d, owner Q-JL-9 a) a time-up plays the ranking's moment when the ranking has a first place (its win by rule)
    const r = g.result, paths = (r?.paths ?? []).filter(p => ['territory', 'science', 'economy', 'exploration', 'diplomacy'].includes(p?.path));
    const ranked = !!r?.timeout && (r.ranks ?? []).some(x => x?.rank === 1);
    const key = `${g.posted}:${r?.bell}`;
    if (!r || (r.timeout ? !ranked : !paths.length) || lvl === 'off' || (seen && seen.v === 1 && seen.key === key)) return go();
    try { demo()?.section?.set('vm', { v: 1, key }); } catch { /* played once on this page only */ }
    box.classList.add('dw-vm');
    let play = null;
    vmEnd = () => { play?.stop(); go(); };
    vmSkip = (how, at) => { if (play?.skip?.(how, at) ?? false) go(); };
    const late = setTimeout(() => { if (!play) vmEnd?.(); }, 1_500);
    loadMoment().then(M => {
      clearTimeout(late);
      if (started) return;
      const plan = M?.momentPlan(r, g.player);
      if (!plan) return go();
      box.dataset.dwMoment = plan.segs.map(x => x.path).join('+');
      play = M.playMoment(doc, plan, { still: lvl !== 'full', lang: L(), onEnd: go });
    });
  }
  // (a key or a press while the moment stands ends it — and only that: before the overlay is in, the screen under it is hidden)
  // (verify-pr751) not the browser's own keys: a chord with Ctrl / ⌘ / Alt (reload, find, the address bar…) and F1–F12 pass
  // through untouched; a key HELD since before the win (auto-repeat) is swallowed but does not skip — only a fresh press does
  win.addEventListener('keydown', e => { if (!vmEnd || e.ctrlKey || e.metaKey || e.altKey || /^F\d{1,2}$/.test(e.key) || ['Shift', 'Control', 'Alt', 'Meta'].includes(e.key)) return; e.preventDefault(); e.stopPropagation(); if (!e.repeat) vmSkip('key', e.timeStamp); }, true);
  win.addEventListener('click', e => { if (!vmEnd) return; e.preventDefault(); e.stopPropagation(); vmSkip('click', e.timeStamp); }, true);
  // (verify-pr752) …and no click on the result screen while it holds after "Skip" (SKIP_HOLD_MS): Enter pressed twice on
  // Skip pressed "Keep looking" — where the focus goes — and closed the screen (the CSS rule holds the pointer, the slider's drag)
  win.addEventListener('click', e => { if (!e.target?.closest?.('#demo-result.dw-hold')) return; e.preventDefault(); e.stopPropagation(); }, true);
  /** (solo-war-p6) The result's number (the save's section keeps how many inputs it read, so a reload reads the same). */
  async function resultNumber() {
    const D = demo(), all = D?.inputs?.() ?? [], kept = D?.section?.get('warno');
    const n = kept && kept.v === 1 && Number.isInteger(kept.n) && kept.n <= all.length ? kept.n : all.length;
    const rec = warRecord({ world: D?.mode?.world ?? '', seed: D?.mode?.seed ?? null, player: g.player, posted: g.posted, inputs: all.slice(0, n), result: g.result });
    const hash = await warHash(rec);
    if (!kept || kept.hash !== hash || kept.n !== n) { try { D?.section?.set('warno', { v: 1, n, hash }); } catch { /* shown, not kept */ } }
    return { hash, no: warNumber(hash) };
  }
  /** (Pot PR 6) The card's pot and record facts for the player (`{pot, rep, film, names, l}` — a partial cardModel). */
  function mineParts(f, hist, film, l) {
    const me = g.player, pot = potCard(g.prize, me);
    let row = null;
    try { row = tally(f.log, { over: true })[me] ?? null; } catch { row = null; }
    const rep = repCard(row, hist?.[me] ?? null), names = [0, 1, 2, 3, 4, 5].map(n => name(n));
    return { l, pot, rep, film, names };
  }
  let card = null;
  function shareParts(box, { rm, events, f, l, matchBells, mine = {} }) {
    const st = SHARE_TEXT[l], acts = box.querySelector('.dr-acts'), h2 = box.querySelector('#demo-result-title');
    const stats = pactStats(f.log, g.player), turns = Math.max(0, Math.min(matchBells, g.result.bell - g.posted));
    // war_end (the score is the reveal's own; secs: the match's turns × the turn's seconds — the world's clock, not the tab's)
    const res = g.result.timeout ? 'timeout' : g.result.state === 'won' ? 'won' : 'lost';
    let rows = [];
    try { rows = deps.standingsModel?.(g) ?? []; } catch { rows = []; }
    const rank = rankOf(rows, g.player, g.result), me = rows.find(r => r.nation === g.player);
    once('end', 'war_end', { result: res, path: (g.result.paths ?? []).map(p => p.path).join('+') || null, rank, turns, secs: turns * (g.turnSecs ?? 12),
      betrayals: stats.betrayals, player_betrayed: stats.betrayed, player_was_betrayed: stats.wasBetrayed, pin_score: rm.score.correct });
    if (!acts || !h2) return;
    acts.insertAdjacentHTML('afterbegin', `<button type="button" data-dw="card" aria-expanded="false" aria-controls="dw-share">${esc(st.card)}</button>`);
    // (the number's line is laid out NOW, empty, and filled when the hash is in: the card's height is final before the page
    //  places the first focus — resultFirstFocus — so a line arriving later never pushes "Keep looking" out of sight)
    if (!box.querySelector('.dw-warno')) h2.insertAdjacentHTML('afterend', '<p class="dw-warno" aria-hidden="true">&nbsp;</p>');
    resultNumber().then(({ no }) => {
      box.dataset.dwWar = String(no);
      const line = box.querySelector('.dw-warno');
      if (line) { line.dataset.dwWarno = String(no); line.textContent = st.warNo(no); line.removeAttribute('aria-hidden'); }
      const allyN = rm.ally, allyCard = allyN === null ? null : rm.cards.find(c => c.nation === allyN);
      let best = '';
      try { best = me?.best ? deps.standWords?.(me.best) ?? '' : ''; } catch { best = ''; }
      const link = warUrl(win.location.href, mode().seed ?? 1);
      const m = cardModel({ l, no, turns, turnSecs: g.turnSecs ?? 12, nation: name(g.player), rank, best, stats,
        ally: allyCard ? { name: name(allyN), guess: allyCard.pin && allyCard.pin !== '?' ? optionWord(allyCard.pin, l).long : null, truth: allyCard.persona ? optionWord(allyCard.persona, l).long : null } : null,
        score: { correct: rm.score.correct, of: rm.score.of }, link, events, matchBells, pot: mine.pot ?? null, rep: mine.rep ?? null, film: !!mine.film, names: mine.names ?? [] });
      card = { m, text: cardText(m), blob: null };
      box.dataset.dwCard = '1';
    }).catch(e => { box.dataset.dwCardError = String(e?.message ?? e); });
  }
  /** The picture (made once): a canvas the card is painted on, as a PNG Blob (null when this browser cannot). */
  async function cardPng() {
    if (!card) return null;
    if (card.blob) return card.blob;
    const cv = doc.createElement('canvas');
    cv.width = CARD_W; cv.height = CARD_H;
    const ctx = cv.getContext?.('2d');
    if (!ctx) return null;
    let img = null;
    try {
      const url = URL.createObjectURL(new Blob([svgForImage(flag(g.player))], { type: 'image/svg+xml' }));
      img = await new Promise(res => { const i = new win.Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = url; });
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch { img = null; }
    drawCard(ctx, card.m, { flag: img, fill: (deps.fill ?? [])[g.player] ?? '#8a6a1c' });
    card.blob = await new Promise(res => { try { cv.toBlob(b => res(b), 'image/png'); } catch { res(null); } });
    return card.blob;
  }
  function openCard(box, btn) {
    const l = L(), st = SHARE_TEXT[l];
    let sec = box.querySelector('#dw-share');
    if (sec) { sec.hidden = !sec.hidden; btn.setAttribute('aria-expanded', String(!sec.hidden)); return; }
    if (!card) return;
    const canShare = typeof win.navigator?.share === 'function';
    box.querySelector('.dr-acts')?.insertAdjacentHTML('beforebegin', `<section class="dw-share" id="dw-share" aria-labelledby="dw-share-h"><h3 id="dw-share-h">${esc(st.cardH)}</h3><pre class="dw-text" data-dw-text data-pot="card" tabindex="0">${esc(card.text)}</pre><div class="dw-sbtn"><button type="button" data-dw="copy">${esc(st.copy)}</button><button type="button" data-dw="png">${esc(st.png)}</button>${canShare ? `<button type="button" data-dw="share">${esc(st.share)}</button>` : ''}<button type="button" data-dw="link">${esc(st.link)}</button></div><p class="dw-status" role="status" aria-live="polite"></p><img class="dw-pic" alt="${esc(st.picAlt(card.m.no))}" hidden></section>`);
    btn.setAttribute('aria-expanded', 'true');
    sec = box.querySelector('#dw-share');
    cardPng().then(b => { const im = sec.querySelector('.dw-pic'); if (b && im) { im.src = URL.createObjectURL(b); im.hidden = false; } });
  }
  const say = (box, text) => { const p = box.querySelector('#dw-share .dw-status'); if (p) p.textContent = text; };
  async function copyText(text) {
    try { await win.navigator.clipboard.writeText(text); return true; } catch { /* the old way below */ }
    try {
      const ta = doc.createElement('textarea');
      ta.value = text; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0';
      doc.body.appendChild(ta); ta.select();
      const ok = doc.execCommand?.('copy');
      ta.remove();
      return !!ok;
    } catch { return false; }
  }
  async function shareAct(box, what) {
    const st = SHARE_TEXT[L()];
    if (!card) return;
    if (what === 'copy') { const ok = await copyText(card.text); say(box, ok ? st.copied : st.failed); if (ok) T()?.track('share', { kind: 'copy' }); return; }
    if (what === 'link') { const ok = await copyText(card.m.link); say(box, ok ? st.linkCopied : st.failed); if (ok) T()?.track('share', { kind: 'link' }); return; }
    const blob = await cardPng();
    if (what === 'png') {
      if (!blob) { say(box, st.noPic); return; }
      const a = doc.createElement('a');
      a.href = URL.createObjectURL(blob); a.download = cardFileName(card.m); a.hidden = true;
      doc.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000);
      say(box, st.saved); T()?.track('share', { kind: 'png' });
      return;
    }
    if (what === 'share') {
      const file = blob && typeof win.File === 'function' ? new win.File([blob], cardFileName(card.m), { type: 'image/png' }) : null;
      const withFile = file && win.navigator.canShare?.({ files: [file] });
      try {
        await win.navigator.share(withFile ? { files: [file], text: card.text } : { text: card.text, url: card.m.link });
        say(box, st.shared); T()?.track('share', { kind: withFile ? 'png' : 'link' });
      } catch { /* the player closed the sheet */ }
    }
  }
  /** (1) the cards turn one by one (the player's own at once), then the missing persona and the score. */
  function revealRun(sec, still, onEnd) {
    const cards = [...(sec?.querySelectorAll('.dw-card:not(.dw-you)') ?? [])];
    let timers = [], done = false, next = null;
    const finish = () => { if (done) return; done = true; for (const x of timers) clearTimeout(x); for (const c of cards) c.classList.add('dw-on'); sec?.classList.add('dw-done'); onEnd?.(); const n = next; next = null; n?.(); };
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
  function timelineRun(sec, events, { l, name, still, onEnd }) {
    const line = sec?.querySelector('.dw-line'), cap = sec?.querySelector('.dw-caption'), marks = [...(line?.querySelectorAll('.dw-ev') ?? [])];
    let raf = null, done = false, next = null;
    const show = frac => {
      line?.style.setProperty('--at', `${(frac * 100).toFixed(2)}%`);
      line?.querySelector('.dw-cursor')?.style.setProperty('left', `${(frac * 100).toFixed(2)}%`);
      let last = null;
      for (const m of marks) { const on = parseFloat(m.style.left) <= frac * 100 + 0.01; m.classList.toggle('dw-seen', on); if (on) last = m; }
      if (cap && last) { const e = events[Number(last.style.getPropertyValue('--i'))]; if (e) cap.textContent = `${e.T}: ${eventText(e, l, name)}`; }
    };
    const finish = () => { if (done) return; done = true; if (raf) (win.cancelAnimationFrame ?? clearTimeout)(raf); line?.classList.add('dw-all'); show(1); if (cap && events.length) cap.textContent = `${events[events.length - 1].T}: ${eventText(events[events.length - 1], l, name)}`; onEnd?.(); const n = next; next = null; n?.(); };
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
  function lapseRun(sec, fr, { castles, events = [], result = null, player = null, l, matchBells, still, onEnd, onPlay }) {
    const cv = sec?.querySelector('.dw-canvas'), turnEl = sec?.querySelector('.dw-turn'), legend = sec?.querySelector('.dw-legend'), t = RESULT_TEXT[l];
    const scrub = sec?.querySelector('.dw-scrub');
    const end = endTurn(fr), fill = deps.fill ?? [];
    let raf = null, done = false, view = null;
    const ctx = cv?.getContext?.('2d');
    // (Q-TL-1 / Q-TL-2) the castle pulses and the betrayals' † marks, each started the first time its turn is drawn
    let marks = [];
    try { marks = fr ? lapseMarks(events, { fr, castles, tileHex: deps.geo.tileHex }) : []; } catch { marks = []; }
    const started = new Map(), seen = { pulse: 0, betray: 0 };
    const live = now => marks.filter(m => started.has(m) && markLook(m, now - started.get(m)));
    /** The turn `T`; `now` (the run's clock) draws the marks — null (the last frame, the slider, reduced motion): none. */
    const draw = (T, now = null) => {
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
      const drawCastles = () => { for (const c of castles ?? []) {
        const hx = deps.geo.tileHex(c.p, c.q, c.tile); if (!hx) continue;
        const p = hexXY(hx.q, hx.r, s), o = land.get(`${c.p},${c.q},${c.tile}`);
        ctx.beginPath(); ctx.arc(view.ox + p.x, view.oy + p.y, Math.max(3, s * 1.1), 0, Math.PI * 2);
        ctx.lineWidth = 2; ctx.strokeStyle = '#1d2a26'; ctx.stroke();
        ctx.beginPath(); ctx.arc(view.ox + p.x, view.oy + p.y, Math.max(1.5, s * 0.55), 0, Math.PI * 2);
        ctx.fillStyle = o === undefined ? '#fff' : fill[o] ?? '#888'; ctx.fill();
      } };
      if (now !== null) {
        for (const m of marks) if (m.T <= T && !started.has(m)) { started.set(m, now); seen[m.kind]++; }
        const on = live(now), at = m => { const p = hexXY(m.q, m.r, s); return { x: view.ox + p.x, y: view.oy + p.y }; };
        // the betrayed land flashes red once (under the castles and the marks)
        for (const m of on) {
          const k = m.kind === 'betray' ? markLook(m, now - started.get(m)).flash : 0;
          if (!(k > 0)) continue;
          ctx.fillStyle = `rgba(214,30,40,${(0.7 * k).toFixed(3)})`;
          for (const x of view.tiles) if (land.get(x.key) === m.b) { hex(view.ox + x.x * s, view.oy + x.y * s, s * 0.98); ctx.fill(); }
        }
        drawCastles();
        for (const m of on) {
          const lk = markLook(m, now - started.get(m)), p = at(m);
          ctx.save(); ctx.globalAlpha = lk.alpha;
          if (m.kind === 'pulse') {
            const r0 = Math.max(3, s * 1.1);
            ctx.beginPath(); ctx.arc(p.x, p.y, r0 + lk.grow * Math.max(10, s * 3.2), 0, Math.PI * 2);
            ctx.lineWidth = 4; ctx.strokeStyle = '#1d2a26'; ctx.stroke();
            ctx.lineWidth = 2.5; ctx.strokeStyle = fill[m.nation] ?? '#888'; ctx.stroke();
          } else {
            // the timeline's own betrayal mark: a red square with the white † (EVENT_MARKS.betray)
            const z = Math.max(14, s * 3.2);
            ctx.fillStyle = '#9b1f2a'; ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5;
            ctx.fillRect(p.x - z / 2, p.y - z / 2, z, z); ctx.strokeRect(p.x - z / 2, p.y - z / 2, z, z);
            ctx.fillStyle = '#fff'; ctx.font = `800 ${Math.round(z * 0.72)}px system-ui, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
            ctx.fillText(EVENT_MARKS.betray, p.x, p.y + z * 0.04);
          }
          ctx.restore();
        }
        if (cv) { cv.dataset.dwPulses = String(seen.pulse); cv.dataset.dwBetrays = String(seen.betray); cv.dataset.dwLive = String(on.length); cv.dataset.dwLiveKinds = [...new Set(on.map(m => m.kind))].join(','); }
      } else { drawCastles(); if (cv) { cv.dataset.dwLive = '0'; cv.dataset.dwLiveKinds = ''; } }
      if (turnEl) { turnEl.textContent = t.turn(T, matchBells); turnEl.dataset.dwTurn = String(T); }
      if (legend) {
        const c = countsOf(land);
        legend.innerHTML = c.map((k, n) => `<li data-dw-tiles="${n}:${k}"><i style="background:${fill[n] ?? '#888'}"></i>${esc(name(n))} ${esc(t.tiles(k))}</li>`).join('');
      }
    };
    // (Q-TL-4) the turn slider under the map, once it has played: ←/→ (the range input's own keys), a drag, a tap — no marks
    const showScrub = on => { if (!scrub) return; scrub.hidden = !on; if (on) { scrub.max = String(end); scrub.value = String(end); scrub.setAttribute('aria-valuetext', t.turn(end, matchBells)); } };
    scrub?.addEventListener('input', () => { if (!done) return; const T = Math.max(0, Math.min(end, Number(scrub.value) || 0)); draw(T); if (T === end) finalFrame(); else if (cv) delete cv.dataset.dwFinal; scrub.setAttribute('aria-valuetext', t.turn(T, matchBells)); });
    // (timelapse-full G2, item A #751) the timelapse ENDS on the winner's final frame: victorymoment.mjs drawVictoryFrame at
    // t = 1 with no veil, over the last turn's map — the lead path of momentPlan (the player's own path first, else the
    // record's order), in the winner's colour and crest, the path's name its only words. A still picture: drawn whenever the
    // last turn is (the run's end, Skip, reduced motion, Replay's end, a reload, the slider back at the end). None on a time-up
    // (Q-VM-3: the `result.timeout` guard below — since judge-lines-d a time-up's momentPlan is the ranking's, played before the
    // screen, not here; Q-JLD-1) or with Effects off (as the moment itself); the chunk is the moment's own lazy one.
    const finalFrame = () => {
      if (cv) delete cv.dataset.dwFinal;
      const paths = (result?.paths ?? []).filter(p => ['territory', 'science', 'economy', 'exploration', 'diplomacy'].includes(p?.path));
      if (!ctx || !result || result.timeout || !paths.length || motionLevel() === 'off') return;
      loadMoment().then(M => {
        if (!done || Number(turnEl?.dataset.dwTurn ?? end) !== end) return;   // (the slider moved away meanwhile)
        const plan = M?.momentPlan(result, player), seg = plan?.segs?.[0];
        if (!seg || cv.dataset.dwFinal) return;
        if (M.drawVictoryFrame(ctx, seg.path, seg.nations, { w: cv.width, h: cv.height }, { t: 1, lang: l, veil: false })) cv.dataset.dwFinal = seg.path;
      });
    };
    const finish = () => { if (done) return; done = true; if (raf) (win.cancelAnimationFrame ?? clearTimeout)(raf); draw(end); finalFrame(); sec?.classList.add('dw-done'); showScrub(!!fr); onEnd?.(); };
    const play = () => {
      done = false;
      onPlay?.();   // (timelapse-full G1: "Replay" plays it again — "Skip" stands in it again until it ends)
      showScrub(false); started.clear(); seen.pulse = 0; seen.betray = 0; if (cv) delete cv.dataset.dwFinal;
      // (a mark still showing at the last turn — a castle taken on the winning turn — plays out, ≤ 1 s more, before the end)
      const t0 = performance.now(), tick = () => { if (done) return; const now = performance.now(), k = Math.min(1, (now - t0) / PACE.lapse); draw(Math.round(k * end), now); if (k >= 1 && !live(now).length) finish(); else raf = (win.requestAnimationFrame ?? (f => setTimeout(f, 16)))(tick); };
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
  // (solo-war-p6 put the saved war's seed into the address on any other "Play again" / "Start over", so the page replayed
  //  the same war. live-playtest-1215, owner Q-LPT-6 (a): those now draw a NEW seed — boot.mjs's start-over handler, after
  //  its confirm. Same war / New war below still set their own.)
  // the screen's own buttons (skip, events, the result card, and Same war / New war: ?seed= before boot.mjs starts over)
  win.addEventListener('click', e => {
    const b = e.target?.closest?.('#demo-result [data-dw], #demo-result [data-war-new], #demo-result [data-war-same]');
    if (!b) return;
    if (b.dataset.warNew || b.dataset.warSame) {
      // (solo-war-p6: the seed into the address — ?seed=N, warmode.mjs — so the page boot.mjs loads again plays that war;
      //  "Same war again" keeps this one's, "New war" draws a new one)
      const same = !!b.dataset.warSame, seed = same ? mode().seed ?? null : newSeed();
      T()?.track('rematch', { same_seed: same });
      T()?.markRematch?.();
      if (seed !== null) { try { win.history.replaceState(win.history.state, '', rematchUrl(win.location.href, seed, { defaultMode: mode().defaultMode ?? 'war' })); } catch { /* the same address, then */ } }
      return;   // (boot.mjs's own click handler starts over — the page loads the new address)
    }
    if (b.dataset.dw === 'card') { e.preventDefault(); openCard(b.closest('#demo-result'), b); return; }
    if (['copy', 'png', 'share', 'link'].includes(b.dataset.dw)) { e.preventDefault(); shareAct(b.closest('#demo-result'), b.dataset.dw); return; }
    if (b.dataset.dw === 'skip') {
      e.preventDefault();
      // (verify-pr752) the focus going to "Keep looking" scrolls the card (goalhud.mjs revealInCard), so on a phone another
      // control comes under the finger — the turn slider, after a Skip in the timelapse at 390x844: the second tap of a
      // double tap moved the map off its last turn. The card takes no press for SKIP_HOLD_MS after a Skip (nor a click by
      // key: the capture listener beside the moment's).
      const held = b.closest('#demo-result');
      held?.classList.add('dw-hold');
      setTimeout(() => held?.classList.remove('dw-hold'), SKIP_HOLD_MS);
      for (const r of [...runs]) r.stop(); b.remove(); doc.querySelector('#demo-result [data-dr="look"]')?.focus?.({ preventScroll: true });
    }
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
    measure();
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
    /** (solo-war-p6, tests) the result card's text and number once made, or null. */
    card: () => (card ? { text: card.text, no: card.m.no, link: card.m.link, pot: card.m.pot, rep: card.m.rep, film: card.m.film, names: card.m.names } : null),
    cardPng,
    /** (victory-moments, checks and stills) play a path's moment now — `nations` its winners, the lead first — over the page.
     *  (judge-lines-d) path 'ranking': the time-up ranking's — `nations` in rank order (1st, 2nd, 3rd…). */
    previewMoment: async (path, nations, { still = false, lang = L() } = {}) => { const M = await loadMoment(); const plan = M?.momentPlan(path === 'ranking' ? { bell: 0, state: 'won', timeout: true, ranks: nations.map((nation, i) => ({ nation, rank: i + 1 })) } : { bell: 0, state: 'won', paths: [{ path, nations }] }, g?.player ?? null); return plan ? (M.playMoment(doc, plan, { still, lang }), plan) : null; },
    schemes: GUESS_SCHEMES,
    poll,
  };
  globalThis.__wyllsWarResult = hooks;
  setInterval(poll, 1000);
  poll();
  return hooks;
}
