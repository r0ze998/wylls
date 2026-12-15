// (seat-carve, carved from #745 by the Cursor agent) The open demo tab's side of "bring a ruler" (docs/wylls-mcp/TAB.md). A button, shown once a nation is chosen.
// Pressing it talks to a bridge on this computer (127.0.0.1). The bridge is how an outside ruler plays ONE other
// nation. The button never says which nation, and this file never writes that number into the page.
//
// The button opens the bridge's own small page (http://127.0.0.1:<port>/pair) and that page carries the messages, on
// this computer's demo and on the public https site alike (seat-carve: #745's direct path could not pass the demo's
// no-network fetch shim). Nothing is sent until the button is pressed, so a match with no
// bridge is unchanged and makes no request.
//
// Orders go through the page's own POST /gw/f/sample/pact, the same door the player's diplomacy uses, so a reload
// replays them with the rest of the save.
import { seatView, seatResult } from './seatview.mjs';

const PORT = 17331;
const TEXT = {
  en: { open: 'Open a seat', waiting: 'Looking for the bridge…', on: 'A seat is open', off: 'No bridge on this computer', hint: 'Who takes it stays hidden until the end.' },
  ja: { open: '席を開く', waiting: '中継を探しています…', on: '席が開いています', off: 'このパソコンで中継が動いていません', hint: '誰が座るかは、最後まで分かりません。' },
};
const T = l => TEXT[l === 'en' ? 'en' : 'ja'];

/**
 * The bridge port: `?bridge=<port>`, or 0 to show no button. Default 17331. Filming mode (?film=1, pothud.mjs filmOn: the
 * same address check, not imported so the pot's module stays out of this chunk) shows no button either.
 */
export function bridgePort(search = '') {
  const q = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search);
  if (q.get('film') === '1') return 0;
  if (!q.has('bridge')) return PORT;
  const n = Number(q.get('bridge'));
  return Number.isInteger(n) && n >= 0 && n <= 65535 ? n : PORT;
}


/**
 * Start the button. `world`: () => the live world (the demo's __wyllsDemo.world). `lang`: () => 'en' | 'ja'.
 * `fetch` and `open` are the page's (tests pass their own).
 */
export function startSeatBridge(doc = globalThis.document, { world = () => globalThis.__wyllsDemo?.world?.(), lang = () => 'en', search = globalThis.location?.search ?? '' } = {}) {
  const port = bridgePort(search);
  if (!doc || !port) return null;
  const origin = `http://127.0.0.1:${port}`;
  let seat = null, player = null, stop = false, pop = null;
  const box = doc.createElement('div');
  box.id = 'wylls-seat';
  // (seat-carve) #745 put the button at the lower left, where the village's order bar (#hand) covers it (measured at
  // 1280×800: no click reaches it). It is a pill in the row of the "Relations" pill instead (relhud.mjs #demo-rel-btn,
  // same look), placed just right of it and hidden whenever that pill is hidden; the hint is its tooltip. Not on a
  // narrow screen (< 700 px): an outside ruler needs a program running on a computer, not a phone.
  box.innerHTML = `<style>
#wylls-seat{position:fixed;left:-999px;top:150px;z-index:4;visibility:hidden}
#wylls-seat.placed{visibility:visible}
#wylls-seat button{white-space:nowrap;touch-action:manipulation;background:rgba(15,32,29,.94);color:#f4efe0;border:1px solid #c9a24a;border-radius:18px;padding:6px 12px;min-height:32px;font:600 var(--t2,13px)/1.2 var(--ui,system-ui,sans-serif);cursor:pointer;box-shadow:0 3px 10px rgba(0,0,0,.35)}
#wylls-seat button[disabled]{cursor:default;opacity:.85}
#wylls-seat button:focus-visible{outline:3px solid #f0d48a;outline-offset:2px;box-shadow:0 0 0 7px rgba(8,18,16,.8)}
</style><button type="button" data-seat="open"></button>`;
  const btn = box.querySelector('button');
  const paint = (which) => { const t = T(lang()); btn.textContent = t[which]; btn.title = t.hint; btn.setAttribute('aria-label', `${t[which]}. ${t.hint}`); btn.disabled = which === 'on' || which === 'waiting'; };
  paint('open');
  box.hidden = true;
  doc.body.appendChild(box);
  const place = () => {
    const rel = doc.getElementById('demo-rel-btn'), view = doc.defaultView;
    const r = rel && !rel.hidden && view?.getComputedStyle(rel).visibility === 'visible' ? rel.getBoundingClientRect() : null;
    const on = !!r && r.width > 0 && (view?.innerWidth ?? 0) >= 700;
    box.classList.toggle('placed', on);
    if (on) { const left = `${Math.round(r.right + 8)}px`, top = `${Math.round(r.top)}px`; if (box.style.left !== left) box.style.left = left; if (box.style.top !== top) box.style.top = top; }
  };
  const arm = async () => {
    const w = await live();
    let g = null;
    try { g = w?.goal?.(); } catch { g = null; }
    if (stop) return;
    if (g?.player === null || g?.player === undefined) { setTimeout(arm, 400); return; }
    box.hidden = false;
    place();
    const tick = () => { if (stop) return; place(); setTimeout(tick, 500); };
    setTimeout(tick, 500);
  };

  const live = async () => { try { return await world(); } catch { return null; } };
  const postPact = async body => {
    const r = await fetch('/gw/f/sample/pact', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    return r.json();
  };
  const snapshot = async () => {
    const w = await live();
    if (!w || seat === null) return null;
    let goal = null, summary = null, log = [];
    try { goal = w.goal(); } catch { /* not yet */ }
    try { summary = w.summary(); } catch { /* the viewer's summary */ }
    let pace = null;
    try { log = w.pactLog?.() ?? []; } catch { log = []; }
    try { pace = w.seatPace?.(seat) ?? null; } catch { pace = null; }
    return seatView({ goal, summary, seat, log, pace });
  };
  const identities = async () => {
    const w = await live();
    let goal = null;
    try { goal = w?.goal(); } catch { goal = null; }
    return seatResult(goal, seat);
  };

  async function claim(nation) {
    const w = await live();
    let goal = null;
    try { goal = w?.goal(); } catch { goal = null; }
    player = goal?.player ?? null;
    if (player === null) return { ok: false, code: 'NotStarted' };
    const want = Number.isInteger(nation) && nation >= 0 && nation < 6 && nation !== player ? nation : [0, 1, 2, 3, 4, 5].find(n => n !== player);
    const r = await postPact({ op: 'hold', nation: want });
    if (!r?.ok) return { ok: false, code: r?.code ?? 'BadData' };
    seat = want;
    paint('on');
    return { ok: true, nation: want, player };
  }
  async function act(body) {
    if (seat === null) return { ok: false, code: 'NoSeat' };
    // (verify-pr753: the door and the seat come last, so nothing in an order's body can name another door or nation)
    const r = await postPact({ ...body, op: 'seat', nation: seat });
    // (seat-pace) a march answers the next turn a march is taken (TooEarly / Cooldown refusals carry it too)
    return { ok: !!r?.ok, code: r?.code ?? null, queued: !!r?.queued, turn: r?.turn ?? null, ...(Number.isInteger(r?.nextMarchTurn) ? { nextMarchTurn: r.nextMarchTurn } : {}) };
  }
  async function commit() {
    // The open demo's clock runs on its own. A lockstep page (?seatclock=lock) moves one turn when the ruler ends it,
    // so a script can play a whole match without waiting out each 12s turn. The public page never sets this.
    const lock = new URLSearchParams(search).get('seatclock') === 'lock';
    if (lock) { try { globalThis.__wyllsDemo?.skip?.(12_000); } catch { /* no clock */ } }
    return { ok: true, advanced: lock };
  }

  async function handle(cmd, send) {
    if (!cmd || typeof cmd.id !== 'number') return;
    if (cmd.t === 'refresh') { await send('/state', await snapshot()); await send('/reply', { id: cmd.id, ok: true }); }
    else if (cmd.t === 'claim') { const r = await claim(cmd.nation); await send('/reply', { id: cmd.id, ...r }); }
    else if (cmd.t === 'act') { const r = await act(cmd.body ?? {}); await send('/reply', { id: cmd.id, ...r }); }
    else if (cmd.t === 'commit') { const r = await commit(); await send('/reply', { id: cmd.id, ...r }); }
    else if (cmd.t === 'result') { const r = await identities(); await send('/reply', { id: cmd.id, ...r }); }
  }

  // (seat-carve) ONE path, local page or public page: the bridge's own /pair window (same origin as the bridge) carries
  // the messages after the person presses Allow there. #745 also had a "direct" path for a page on 127.0.0.1, but the
  // page's fetch is the demo's no-network shim (boot.mjs demoFetch: any other origin throws), so that path never reached
  // the bridge in a built page; going around the shim would break "nothing leaves the page". postMessage is not fetch.
  let listening = false;
  function viaPopup() {
    pop = window.open(`${origin}/pair`, 'wylls-seat-pair', 'width=440,height=560');
    if (!pop) { paint('off'); return; }
    if (!listening) {
      listening = true;
      window.addEventListener('message', async ev => {
        if (ev.source !== pop || ev.origin !== origin || ev.data?.wylls !== 1 || !ev.data.cmd) return;
        await handle(ev.data.cmd, async (path, body) => { pop.postMessage({ wylls: 1, path, body }, origin); });
      });
    }
    // the window closed before a seat was taken (no bridge running, or closed by hand): the button can be pressed again
    const watch = () => { if (stop || seat !== null) return; if (pop.closed) { paint('open'); return; } setTimeout(watch, 1000); };
    setTimeout(watch, 1000);
  }

  btn.addEventListener('click', () => {
    paint('waiting');
    viaPopup();
  });
  arm();
  return { box, claim, act, snapshot, stop: () => { stop = true; } };
}
