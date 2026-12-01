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
// drawn view — has been the same for COVER_STILL painted frames in a row. At the latest after COVER_MAX_MS whatever stands.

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
  const style = `<style id="${COVER_ID}-css">#${COVER_ID}{position:fixed;inset:0;z-index:2147483000;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;background:#10221f;color:#e8dfc8;font:16px system-ui,sans-serif;pointer-events:none;animation:${COVER_ID}-off 0s ${COVER_MAX_MS + 1000}ms forwards}@keyframes ${COVER_ID}-off{to{visibility:hidden}}#${COVER_ID} img{width:56px;height:56px;opacity:.9}#${COVER_ID}[hidden]{display:none}</style>`;
  // (the CSS animation hides the cover by itself COVER_MAX_MS + 1 s after the first paint even if no script of the page runs:
  //  a page that fails to start shows its own state, never a cover for ever)
  // (the page under the cover is NOT hidden — it lays itself out and frames its camera as it would in view: hud/insets.mjs
  //  skips `visibility: hidden` parts, so a hidden page framed the map only after the cover went. The inline script takes
  //  the cover away at the latest time even if the page bundle never runs; a test that reads what is under a point waits
  //  for the cover first — window.__wyllsDemoCover.lifted, or no #demo-cover)
  // (the cover is NOT a hit target — `pointer-events: none` — so the page's own placement hit tests (travelhud.mjs /
  //  relhud.mjs pickSlot `hit`, camphud.mjs elementFromPoint) see the page under it and place the Travelers and
  //  Relations buttons and the camp markers before the cover goes, as without a cover (verify-pr408: they came 10–190 ms
  //  after it). A press while it stands still reaches nothing: the inline script swallows pointer, touch, wheel and key
  //  input in the capture phase at the window while the cover is up, and lets go of it once the cover is gone)
  // (the words are filled by the inline script below before the first paint; the English ones stand without script)
  const block = `var E=['pointerdown','pointerup','mousedown','mouseup','click','dblclick','contextmenu','touchstart','touchmove','touchend','wheel','keydown','keyup'],O={capture:true,passive:false},up=function(){var c=document.getElementById('${COVER_ID}');return!!c&&!c.hidden&&getComputedStyle(c).visibility!=='hidden'},sw=function(e){if(up()){e.preventDefault();e.stopImmediatePropagation();return}for(var i=0;i<E.length;i++)removeEventListener(E[i],sw,O)};for(var i=0;i<E.length;i++)addEventListener(E[i],sw,O);`;
  const script = `<script>(function(){try{${block}var q=new URLSearchParams(location.search).get('lang'),s=null;try{s=localStorage.getItem('ps-lang')}catch(e){}var l=q==='ja'||q==='en'?q:s==='ja'||s==='en'?s:String(navigator.language||'').toLowerCase().indexOf('ja')===0?'ja':'en';var p=document.getElementById('${COVER_ID}-text');if(p)p.textContent=l==='ja'?${JSON.stringify(coverWords('ja'))}:${JSON.stringify(coverWords('en'))};setTimeout(function(){var c=document.getElementById('${COVER_ID}');if(c)c.remove();},${COVER_MAX_MS + 1000});}catch(e){}})();</script>`;
  return `${style}<div id="${COVER_ID}" role="status" aria-live="polite"><img src="art/ui/logo.svg" alt="" aria-hidden="true"><p id="${COVER_ID}-text">${coverWords('en')}</p></div>${script}\n`;
}

const r = n => Math.round(n);
const rectKey = el => { if (!el || !el.getClientRects().length) return '-'; const b = el.getBoundingClientRect(); return `${r(b.left)},${r(b.top)},${r(b.width)},${r(b.height)}`; };

/** What a frame shows, for coverStep: the drawn layout of the parts that moved during load, and the camera. */
export function frameKey(doc = globalThis.document, cam = globalThis.__wyllsMap?.cam) {
  const parts = ['panel', 'rail', 'demo-goal', 'tabs', 'minimap'].map(id => rectKey(doc.getElementById(id)));
  const v = cam?.drawn;
  parts.push(doc.body?.dataset.drawer ?? '', v ? `${r(v.x)},${r(v.y)},${v.zoom.toFixed(4)}` : '-');
  return parts.join('|');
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
    globalThis.__wyllsDemoCover = { lifted: now() };
  };
  const tick = () => {
    if (done) return;
    const cam = globalThis.__wyllsMap?.cam;
    const out = coverStep(s, { ready: !!FS?.playReady || !!FS?.error, moving: !!cam?.moving || !!globalThis.__wyllsMap?.reachFly, key: frameKey(doc, cam), now: now() });
    s = out.s;
    if (out.lift) lift(); else requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  // (a hidden tab paints no frames: the cover still goes at the latest time)
  setTimeout(lift, COVER_MAX_MS + 500);
}
